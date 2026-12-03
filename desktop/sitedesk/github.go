package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	ghOwner  = "tqzhaone"
	ghRepo   = "tqzhaone.github.io"
	ghBranch = "main"
	siteURL  = "https://tqzhaone.github.io"
)

type userError string

func (e userError) Error() string { return string(e) }

type APIError struct {
	Status  int
	Message string
}

func (e *APIError) Error() string {
	if e.Message == "" {
		return fmt.Sprintf("GitHub %d", e.Status)
	}
	return e.Message
}

type ghClient struct {
	base  string
	token string
	http  *http.Client
}

func newGitHub(base, token string) *ghClient {
	if base == "" {
		base = "https://api.github.com"
	}
	return &ghClient{
		base:  strings.TrimRight(base, "/"),
		token: token,
		http: &http.Client{
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				if len(via) >= 5 {
					return errors.New("too many redirects")
				}
				if !redirectHostOK(via[0].URL.Host, req.URL.Host) {
					return errors.New("refused redirect")
				}
				return nil
			},
		},
	}
}

func redirectHostOK(from, to string) bool {
	if from == to {
		return true
	}
	switch to {
	case "api.github.com", "raw.githubusercontent.com", "objects.githubusercontent.com", "codeload.github.com":
		return true
	default:
		return false
	}
}

type ghUser struct {
	Login string `json:"login"`
	Name  string `json:"name"`
}

func (c *ghClient) User(ctx context.Context) (ghUser, error) {
	var u ghUser
	err := c.json(ctx, http.MethodGet, "/user", nil, &u)
	return u, err
}

func (c *ghClient) Head(ctx context.Context) (string, error) {
	var ref struct {
		Object struct {
			SHA string `json:"sha"`
		} `json:"object"`
	}
	err := c.json(ctx, http.MethodGet, "/repos/"+ghOwner+"/"+ghRepo+"/git/ref/heads/"+ghBranch, nil, &ref)
	if err != nil {
		return "", err
	}
	if ref.Object.SHA == "" {
		return "", userError("没有读到网站仓库的最新版本。")
	}
	return ref.Object.SHA, nil
}

type treeEntry struct {
	Path string `json:"path"`
	Mode string `json:"mode"`
	Type string `json:"type"`
	SHA  string `json:"sha"`
	Size int    `json:"size"`
}

func (c *ghClient) Tree(ctx context.Context, ref string) ([]treeEntry, error) {
	var out struct {
		Tree      []treeEntry `json:"tree"`
		Truncated bool        `json:"truncated"`
	}
	q := url.Values{"recursive": {"1"}}
	err := c.json(ctx, http.MethodGet, "/repos/"+ghOwner+"/"+ghRepo+"/git/trees/"+url.PathEscape(ref)+"?"+q.Encode(), nil, &out)
	if err != nil {
		return nil, err
	}
	if out.Truncated {
		return nil, userError("仓库文件太多，这次没有列全。")
	}
	return out.Tree, nil
}

func (c *ghClient) ReadFile(ctx context.Context, path, ref string) ([]byte, error) {
	if ref == "" {
		ref = ghBranch
	}
	u := "/repos/" + ghOwner + "/" + ghRepo + "/contents/" + encodeRepoPath(path) + "?ref=" + url.QueryEscape(ref)
	body, _, err := c.call(ctx, http.MethodGet, u, nil, "application/vnd.github.raw")
	return body, err
}

type dirEntry struct {
	Path string `json:"path"`
	Type string `json:"type"`
	Name string `json:"name"`
}

func (c *ghClient) ListDir(ctx context.Context, path, ref string) ([]dirEntry, error) {
	if ref == "" {
		ref = ghBranch
	}
	u := "/repos/" + ghOwner + "/" + ghRepo + "/contents/" + encodeRepoPath(path) + "?ref=" + url.QueryEscape(ref)
	body, _, err := c.call(ctx, http.MethodGet, u, nil, "application/vnd.github+json")
	if err != nil {
		return nil, err
	}
	var entries []dirEntry
	if err := json.Unmarshal(body, &entries); err != nil {
		return nil, userError("没有读到文件夹里的文件。")
	}
	return entries, nil
}

type filePut struct {
	Path    string
	Text    string
	Data    []byte
	Textual bool
}

type jsonPut struct {
	Path     string
	Fallback []byte
	Mutate   func([]byte) (any, error)
}

type commitResult struct {
	SHA  string
	Docs map[string][]byte
}

// Commit writes one commit on main, the same way the website's admin page does.
// JSON files are read again on each attempt, so a commit made in between is not overwritten.
func (c *ghClient) Commit(ctx context.Context, message string, files []filePut, remove []string, docs []jsonPut) (commitResult, error) {
	blobs := make([]treeItem, 0, len(files))
	for _, f := range files {
		var payload any
		if f.Textual {
			payload = map[string]string{"content": f.Text, "encoding": "utf-8"}
		} else {
			payload = map[string]string{"content": base64.StdEncoding.EncodeToString(f.Data), "encoding": "base64"}
		}
		var made struct {
			SHA string `json:"sha"`
		}
		if err := c.json(ctx, http.MethodPost, "/repos/"+ghOwner+"/"+ghRepo+"/git/blobs", payload, &made); err != nil {
			return commitResult{}, err
		}
		if made.SHA == "" {
			return commitResult{}, userError("图片或文件没有上传成功。")
		}
		sha := made.SHA
		blobs = append(blobs, treeItem{Path: f.Path, Mode: "100644", Type: "blob", SHA: &sha})
	}

	var last commitResult
	for attempt := 0; attempt < 4; attempt++ {
		head, err := c.Head(ctx)
		if err != nil {
			return commitResult{}, err
		}
		var base struct {
			Tree struct {
				SHA string `json:"sha"`
			} `json:"tree"`
		}
		if err := c.json(ctx, http.MethodGet, "/repos/"+ghOwner+"/"+ghRepo+"/git/commits/"+head, nil, &base); err != nil {
			return commitResult{}, err
		}
		tree := append([]treeItem(nil), blobs...)
		saved := map[string][]byte{}
		for _, doc := range docs {
			current, err := c.ReadFile(ctx, doc.Path, head)
			if err != nil {
				var api *APIError
				if errors.As(err, &api) && api.Status == http.StatusNotFound {
					current = doc.Fallback
				} else {
					return commitResult{}, err
				}
			}
			next, err := doc.Mutate(current)
			if err != nil {
				return commitResult{}, err
			}
			text, err := marshalDoc(next)
			if err != nil {
				return commitResult{}, err
			}
			var blob struct {
				SHA string `json:"sha"`
			}
			if err := c.json(ctx, http.MethodPost, "/repos/"+ghOwner+"/"+ghRepo+"/git/blobs", map[string]string{
				"content":  string(text),
				"encoding": "utf-8",
			}, &blob); err != nil {
				return commitResult{}, err
			}
			sha := blob.SHA
			tree = append(tree, treeItem{Path: doc.Path, Mode: "100644", Type: "blob", SHA: &sha})
			saved[doc.Path] = text
		}
		gone, err := c.deletions(ctx, head, remove, tree)
		if err != nil {
			return commitResult{}, err
		}
		tree = append(tree, gone...)
		if len(tree) == 0 {
			return commitResult{SHA: head, Docs: saved}, nil
		}
		var newTree struct {
			SHA string `json:"sha"`
		}
		if err := c.json(ctx, http.MethodPost, "/repos/"+ghOwner+"/"+ghRepo+"/git/trees", map[string]any{
			"base_tree": base.Tree.SHA,
			"tree":      tree,
		}, &newTree); err != nil {
			return commitResult{}, err
		}
		var made struct {
			SHA string `json:"sha"`
		}
		if err := c.json(ctx, http.MethodPost, "/repos/"+ghOwner+"/"+ghRepo+"/git/commits", map[string]any{
			"message": message,
			"tree":    newTree.SHA,
			"parents": []string{head},
		}, &made); err != nil {
			return commitResult{}, err
		}
		err = c.json(ctx, http.MethodPatch, "/repos/"+ghOwner+"/"+ghRepo+"/git/refs/heads/"+ghBranch, map[string]string{"sha": made.SHA}, nil)
		if err == nil {
			return commitResult{SHA: made.SHA, Docs: saved}, nil
		}
		var api *APIError
		if errors.As(err, &api) && (api.Status == 422 || api.Status == 409) && attempt < 3 {
			last = commitResult{}
			continue
		}
		return commitResult{}, err
	}
	if last.SHA != "" {
		return last, nil
	}
	return commitResult{}, userError("网站刚被改过，请再试一次。")
}

type treeItem struct {
	Path string  `json:"path"`
	Mode string  `json:"mode"`
	Type string  `json:"type"`
	SHA  *string `json:"sha"`
}

func (c *ghClient) deletions(ctx context.Context, head string, remove []string, already []treeItem) ([]treeItem, error) {
	byDir := map[string][]string{}
	for _, p := range remove {
		i := strings.LastIndex(p, "/")
		if i <= 0 {
			continue
		}
		byDir[p[:i]] = append(byDir[p[:i]], p)
	}
	var out []treeItem
	for dir, paths := range byDir {
		entries, err := c.ListDir(ctx, dir, head)
		if err != nil {
			var api *APIError
			if errors.As(err, &api) && api.Status == http.StatusNotFound {
				continue
			}
			return nil, err
		}
		present := map[string]bool{}
		for _, e := range entries {
			present[e.Path] = true
		}
		for _, p := range paths {
			if !present[p] {
				continue
			}
			skip := false
			for _, item := range already {
				if item.Path == p {
					skip = true
					break
				}
			}
			if skip {
				continue
			}
			out = append(out, treeItem{Path: p, Mode: "100644", Type: "blob", SHA: nil})
		}
	}
	return out, nil
}

func (c *ghClient) json(ctx context.Context, method, path string, body, dest any) error {
	data, _, err := c.call(ctx, method, path, body, "application/vnd.github+json")
	if err != nil || dest == nil || len(bytes.TrimSpace(data)) == 0 {
		return err
	}
	if err := json.Unmarshal(data, dest); err != nil {
		return err
	}
	return nil
}

func (c *ghClient) call(ctx context.Context, method, path string, body any, accept string) ([]byte, int, error) {
	var r io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, 0, err
		}
		r = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.base+path, r)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Accept", accept)
	req.Header.Set("User-Agent", "SiteDesk/1.0 (tqzhaone.github.io)")
	req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) || errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return nil, 0, context.DeadlineExceeded
		}
		return nil, 0, err
	}
	defer resp.Body.Close()
	const maxBody = 120 << 20
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxBody+1))
	if err != nil {
		return nil, resp.StatusCode, err
	}
	if len(data) > maxBody {
		return nil, resp.StatusCode, userError("文件太大，没有读完。")
	}
	if resp.StatusCode >= 300 {
		msg := strings.TrimSpace(string(data))
		var wrapped struct {
			Message string `json:"message"`
		}
		if json.Unmarshal(data, &wrapped) == nil && wrapped.Message != "" {
			msg = wrapped.Message
		}
		if len(msg) > 180 {
			msg = msg[:180]
		}
		return nil, resp.StatusCode, &APIError{Status: resp.StatusCode, Message: msg}
	}
	return data, resp.StatusCode, nil
}

func encodeRepoPath(p string) string {
	parts := strings.Split(p, "/")
	for i, part := range parts {
		parts[i] = url.PathEscape(part)
	}
	return strings.Join(parts, "/")
}

func explainAPI(err error) string {
	if errors.Is(err, context.DeadlineExceeded) {
		return "连接 GitHub 超时，请再试一次。"
	}
	var api *APIError
	if !errors.As(err, &api) {
		return "连不上 GitHub，检查一下网络再试。"
	}
	switch api.Status {
	case http.StatusUnauthorized:
		return "密钥无效或已过期。请到 GitHub 重新生成一把，再粘贴进来。"
	case http.StatusForbidden:
		low := strings.ToLower(api.Message)
		if strings.Contains(low, "rate limit") || strings.Contains(low, "secondary") {
			return "GitHub 的调用次数暂时用完了，过几分钟再试。"
		}
		return "这把密钥不能改这个仓库。请确认只勾了 tqzhaone.github.io，并且 Contents 是 Read and write。"
	case http.StatusNotFound:
		return "没有找到要改的内容。也许另一台设备刚删过，刷新后再试。"
	case 409, 422:
		return "网站刚被改过，请再试一次。"
	default:
		if api.Message != "" {
			return fmt.Sprintf("GitHub 返回了错误（%d）：%s", api.Status, api.Message)
		}
		return fmt.Sprintf("GitHub 返回了错误（%d）。", api.Status)
	}
}

func publicErr(err error) (int, string) {
	if err == nil {
		return http.StatusOK, ""
	}
	var ue userError
	if errors.As(err, &ue) {
		return http.StatusBadRequest, string(ue)
	}
	var api *APIError
	if errors.As(err, &api) {
		code := api.Status
		if code < 400 || code > 599 {
			code = http.StatusBadGateway
		}
		return code, explainAPI(err)
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return http.StatusGatewayTimeout, "连接 GitHub 超时，请再试一次。"
	}
	var urlErr *url.Error
	if errors.As(err, &urlErr) {
		return http.StatusBadGateway, "连不上 GitHub，检查一下网络再试。"
	}
	log.Printf("site desk: %v", err)
	return http.StatusBadGateway, "没有完成，请再试一次。"
}

func withTimeout(parent context.Context, d time.Duration) (context.Context, context.CancelFunc) {
	if parent == nil {
		parent = context.Background()
	}
	return context.WithTimeout(parent, d)
}
