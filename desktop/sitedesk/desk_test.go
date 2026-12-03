package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestFrontMatterMatchesSiteStyle(t *testing.T) {
	meta := map[string]any{
		"title":   "How to Design Organic Afterglow Probes?",
		"date":    "2026-11-28",
		"tags":    []string{"随笔"},
		"summary": "A & B",
		"pinned":  true,
	}
	got := stringifyFrontMatter(meta, "正文\n")
	want := "---\ntitle: \"How to Design Organic Afterglow Probes?\"\ndate: 2026-11-28\ntags: [\"随笔\"]\nsummary: \"A & B\"\npinned: true\n---\n正文\n"
	if got != want {
		t.Fatalf("got:\n%s\nwant:\n%s", got, want)
	}
}

func TestPhotoJSONMatchesSite(t *testing.T) {
	raw, err := os.ReadFile("../../site/photos/photos.json")
	if err != nil {
		t.Fatal(err)
	}
	photos, err := decodeList[photoItem](raw)
	if err != nil {
		t.Fatal(err)
	}
	got, err := marshalDoc(photos)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, raw) {
		t.Fatalf("marshal drifted\n got %s\nwant %s", got, raw)
	}
	empty, err := marshalDoc([]newsItem{})
	if err != nil {
		t.Fatal(err)
	}
	if string(empty) != "[]\n" {
		t.Fatalf("empty list %q", empty)
	}
}

func TestRealPostParses(t *testing.T) {
	raw, err := os.ReadFile("../../site/blog/2026-11-28/index.md")
	if err != nil {
		t.Fatal(err)
	}
	meta, body := parseFrontMatter(string(raw))
	if metaString(meta, "title") != "How to Design Organic Afterglow Probes?" {
		t.Fatalf("title %v", meta["title"])
	}
	if !metaBool(meta, "pinned") {
		t.Fatal("expected pinned")
	}
	if !strings.Contains(body, "如何设计有机余辉探针") {
		t.Fatal("body lost")
	}
	if tags := normalizeTags("余辉, 随笔、余辉；notes"); len(tags) != 3 || tags[0] != "余辉" || tags[2] != "notes" {
		t.Fatalf("tags %#v", tags)
	}
}

func TestRendererCopy(t *testing.T) {
	a, err := os.ReadFile("ui/blog-render.js")
	if err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile("../../site/assets/js/blog-render.js")
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(a, b) {
		t.Fatal("ui/blog-render.js is out of date; copy site/assets/js/blog-render.js")
	}
}

func TestAllowedExternal(t *testing.T) {
	if !allowedExternal("https://github.com/settings/personal-access-tokens/new") {
		t.Fatal("token page")
	}
	if !allowedExternal("https://tqzhaone.github.io/blog/hello/") {
		t.Fatal("site")
	}
	if !allowedExternal("https://github.com/tqzhaone/tqzhaone.github.io/actions") {
		t.Fatal("actions")
	}
	for _, bad := range []string{
		"http://github.com/settings/personal-access-tokens/new",
		"https://evil.example/tqzhaone.github.io",
		"https://github.com/other/repo",
		"https://user:pass@github.com/settings/personal-access-tokens",
		"javascript:alert(1)",
	} {
		if allowedExternal(bad) {
			t.Fatalf("allowed %s", bad)
		}
	}
}

func TestMediaPath(t *testing.T) {
	if !safeMediaPath("site/photos/img/p-mx1evn657tb.webp") {
		t.Fatal("photo")
	}
	for _, bad := range []string{
		"site/photos/../index.html",
		"/etc/passwd",
		"site/news/news.json",
		"site/blog/hello/index.md",
		`site\photos\img\a.webp`,
	} {
		if safeMediaPath(bad) {
			t.Fatalf("allowed %s", bad)
		}
	}
}

func TestDeskPublishesWithoutLosingAConcurrentEdit(t *testing.T) {
	git := newMemGit(t)
	gh := httptest.NewServer(git)
	defer gh.Close()
	dir := t.TempDir()
	desk, err := newApp(filepath.Join(dir, "config.json"))
	if err != nil {
		t.Fatal(err)
	}
	desk.apiBase = gh.URL
	desk.now = func() time.Time { return time.Date(2026, 12, 3, 9, 0, 0, 0, time.UTC) }
	ui := httptest.NewServer(desk.routes())
	defer ui.Close()

	evil, _ := http.NewRequest(http.MethodPost, ui.URL+"/api/session", strings.NewReader(`{"token":"x"}`))
	evil.Host = "evil.example"
	evil.Header.Set("X-Site-Desk", "1")
	res, err := http.DefaultClient.Do(evil)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusForbidden {
		t.Fatalf("evil host %d", res.StatusCode)
	}

	cross, _ := http.NewRequest(http.MethodPost, ui.URL+"/api/news", strings.NewReader(`{}`))
	cross.Header.Set("Origin", "https://evil.example")
	cross.Header.Set("X-Site-Desk", "1")
	res, err = http.DefaultClient.Do(cross)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusForbidden {
		t.Fatalf("cross origin %d", res.StatusCode)
	}

	noHeader, _ := http.NewRequest(http.MethodPost, ui.URL+"/api/session", strings.NewReader(`{"token":"`+git.token+`","remember":true}`))
	res, err = http.DefaultClient.Do(noHeader)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusForbidden {
		t.Fatalf("missing header %d", res.StatusCode)
	}

	session := call(t, ui.URL, http.MethodGet, "/api/session", nil)
	if session["ok"] != false {
		t.Fatalf("session %#v", session)
	}

	logged := call(t, ui.URL, http.MethodPost, "/api/session", map[string]any{"token": git.token, "remember": true})
	if logged["login"] != "tqzhaone" {
		t.Fatalf("login %#v", logged)
	}
	saved, err := os.ReadFile(desk.configPath)
	if err != nil || !bytes.Contains(saved, []byte(git.token)) {
		t.Fatalf("token not stored: %v %s", err, saved)
	}
	if mode := fileMode(t, desk.configPath); mode.Mode().Perm() != 0o600 {
		t.Fatalf("config mode %v", mode.Mode().Perm())
	}

	git.failPatch = 1
	made := call(t, ui.URL, http.MethodPost, "/api/news", map[string]any{
		"date": "2026-12-03", "kind": "paper", "text": "论文被接收",
	})
	if made["ok"] != true {
		t.Fatalf("news %#v", made)
	}
	final := string(git.file("site/news/news.json"))
	if !strings.Contains(final, "论文被接收") || !strings.Contains(final, "别处写的") {
		t.Fatalf("concurrent edit lost:\n%s", final)
	}
	if git.messages[len(git.messages)-1] != "新闻：发布「论文被接收」" {
		t.Fatalf("message %q", git.messages)
	}

	png := tinyPNG()
	post := call(t, ui.URL, http.MethodPost, "/api/posts", map[string]any{
		"slug": "afterglow-notes", "isNew": true, "title": "余辉笔记", "date": "2026-11-28",
		"tags": "余辉, 随笔", "summary": "一句", "pinned": true, "lang": "zh",
		"body":   "开头\n\n![](fig.png)",
		"images": []map[string]string{{"name": "fig.png", "data": base64.StdEncoding.EncodeToString(png)}},
	})
	if post["ok"] != true {
		t.Fatalf("post %#v", post)
	}
	md := string(git.file("site/blog/afterglow-notes/index.md"))
	if !strings.Contains(md, "title: \"余辉笔记\"") || strings.Contains(md, "updated:") || !strings.Contains(md, "![](fig.png)") {
		t.Fatalf("markdown:\n%s", md)
	}
	revised := call(t, ui.URL, http.MethodPost, "/api/posts", map[string]any{
		"slug": "hello", "isNew": false, "title": "已有", "date": "2026-11-01", "body": "改过一句",
	})
	if revised["ok"] != true {
		t.Fatalf("update %#v", revised)
	}
	old := string(git.file("site/blog/hello/index.md"))
	if !strings.Contains(old, "updated: 2026-12-03") || !strings.Contains(old, "改过一句") {
		t.Fatalf("update markdown:\n%s", old)
	}
	if !bytes.Equal(git.file("site/blog/afterglow-notes/fig.png"), png) {
		t.Fatal("image bytes")
	}
	again := call(t, ui.URL, http.MethodPost, "/api/posts", map[string]any{
		"slug": "afterglow-notes", "isNew": true, "title": "余辉笔记", "date": "2026-11-28", "body": "x",
	})
	if again["error"] == nil {
		t.Fatal("duplicate slug accepted")
	}

	page, err := http.Get(ui.URL + "/")
	if err != nil {
		t.Fatal(err)
	}
	defer page.Body.Close()
	html, _ := io.ReadAll(page.Body)
	if !bytes.Contains(html, []byte("网站管理")) || page.Header.Get("Content-Security-Policy") == "" {
		t.Fatalf("page %d %s", page.StatusCode, html[:min(200, len(html))])
	}

	blocked := call(t, ui.URL, http.MethodGet, "/media?path=site/photos/../index.html", nil)
	if blocked["error"] == nil {
		t.Fatalf("traversal %#v", blocked)
	}
	_ = call(t, ui.URL, http.MethodDelete, "/api/session", nil)
	if _, err := os.Stat(desk.configPath); !os.IsNotExist(err) {
		t.Fatal("logout left the token file")
	}
}

func call(t *testing.T, base, method, path string, body any) map[string]any {
	t.Helper()
	var r io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		r = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, base+path, r)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("X-Site-Desk", "1")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var out map[string]any
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		t.Fatalf("%s %s: %v", method, path, err)
	}
	return out
}

func fileMode(t *testing.T, path string) os.FileInfo {
	t.Helper()
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	return info
}

func tinyPNG() []byte {
	b, err := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
	if err != nil {
		panic(err)
	}
	return b
}

type memCommit struct {
	tree    string
	files   map[string][]byte
	message string
}

type memGit struct {
	mu        sync.Mutex
	token     string
	head      string
	commits   map[string]*memCommit
	trees     map[string]map[string][]byte
	blobs     map[string][]byte
	failPatch int
	seq       int
	messages  []string
}

func newMemGit(t *testing.T) *memGit {
	t.Helper()
	files := map[string][]byte{
		"site/news/news.json":      []byte("[]\n"),
		"site/photos/photos.json":  mustRead(t, "../../site/photos/photos.json"),
		"site/videos/videos.json":  []byte("[]\n"),
		"site/blog/hello/index.md": []byte("---\ntitle: \"已有\"\ndate: 2026-11-01\n---\n\n旧文\n"),
	}
	g := &memGit{
		token:   "github_pat_test_token_value_ok",
		commits: map[string]*memCommit{},
		trees:   map[string]map[string][]byte{},
		blobs:   map[string][]byte{},
	}
	g.store("c1", "t1", "init", files)
	g.head = "c1"
	return g
}

func mustRead(t *testing.T, path string) []byte {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func (g *memGit) store(commit, tree, message string, files map[string][]byte) {
	g.trees[tree] = files
	g.commits[commit] = &memCommit{tree: tree, files: files, message: message}
}

func (g *memGit) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if r.Header.Get("Authorization") != "Bearer "+g.token {
		http.Error(w, `{"message":"Bad credentials"}`, http.StatusUnauthorized)
		return
	}
	switch {
	case r.Method == http.MethodGet && r.URL.Path == "/user":
		write(w, map[string]string{"login": "tqzhaone", "name": "Tianqi Zhao"})
	case r.Method == http.MethodGet && r.URL.Path == "/repos/"+ghOwner+"/"+ghRepo+"/git/ref/heads/"+ghBranch:
		write(w, map[string]any{"object": map[string]string{"sha": g.head}})
	case r.Method == http.MethodPatch && r.URL.Path == "/repos/"+ghOwner+"/"+ghRepo+"/git/refs/heads/"+ghBranch:
		g.patch(w, r)
	case r.Method == http.MethodGet && strings.Contains(r.URL.Path, "/git/commits/"):
		sha := pathTail(r.URL.Path)
		c, ok := g.commits[sha]
		if !ok {
			http.Error(w, `{"message":"Not Found"}`, http.StatusNotFound)
			return
		}
		write(w, map[string]any{"sha": sha, "tree": map[string]string{"sha": c.tree}})
	case r.Method == http.MethodGet && strings.Contains(r.URL.Path, "/git/trees/"):
		ref := pathTail(r.URL.Path)
		_, files := g.filesFor(ref)
		if files == nil {
			http.Error(w, `{"message":"Not Found"}`, http.StatusNotFound)
			return
		}
		var tree []map[string]any
		for p, b := range files {
			tree = append(tree, map[string]any{"path": p, "mode": "100644", "type": "blob", "sha": "b", "size": len(b)})
		}
		write(w, map[string]any{"truncated": false, "tree": tree})
	case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/git/blobs"):
		var in struct {
			Content  string `json:"content"`
			Encoding string `json:"encoding"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		var data []byte
		if in.Encoding == "base64" {
			b, err := base64.StdEncoding.DecodeString(in.Content)
			if err != nil {
				http.Error(w, err.Error(), 400)
				return
			}
			data = b
		} else {
			data = []byte(in.Content)
		}
		sha := g.next("blob")
		g.blobs[sha] = data
		write(w, map[string]string{"sha": sha})
	case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/git/trees"):
		var in struct {
			Base string     `json:"base_tree"`
			Tree []treeItem `json:"tree"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		files := cloneFiles(g.trees[in.Base])
		for _, item := range in.Tree {
			if item.SHA == nil {
				delete(files, item.Path)
				continue
			}
			files[item.Path] = append([]byte(nil), g.blobs[*item.SHA]...)
		}
		sha := g.next("t")
		g.trees[sha] = files
		write(w, map[string]string{"sha": sha})
	case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/git/commits"):
		var in struct {
			Message string   `json:"message"`
			Tree    string   `json:"tree"`
			Parents []string `json:"parents"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		sha := g.next("c")
		g.store(sha, in.Tree, in.Message, cloneFiles(g.trees[in.Tree]))
		g.messages = append(g.messages, in.Message)
		write(w, map[string]string{"sha": sha})
	case strings.Contains(r.URL.Path, "/contents/"):
		g.contents(w, r)
	default:
		http.Error(w, "unknown "+r.Method+" "+r.URL.Path, http.StatusNotImplemented)
	}
}

func (g *memGit) patch(w http.ResponseWriter, r *http.Request) {
	var in struct {
		SHA string `json:"sha"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	if g.failPatch > 0 {
		g.failPatch--
		files := cloneFiles(g.commits[g.head].files)
		files["site/news/news.json"] = []byte("[{\n \"id\": \"n-other\",\n \"date\": \"2026-12-01\",\n \"kind\": \"other\",\n \"text\": \"别处写的\"\n}\n]\n")
		commit := g.next("c")
		g.store(commit, g.next("t"), "other", files)
		g.head = commit
		http.Error(w, `{"message":"Reference cannot be updated"}`, http.StatusConflict)
		return
	}
	if _, ok := g.commits[in.SHA]; !ok {
		http.Error(w, `{"message":"Object does not exist"}`, http.StatusUnprocessableEntity)
		return
	}
	g.head = in.SHA
	write(w, map[string]string{"ref": "refs/heads/main"})
}

// lastStored is the commit sha most recently created by store via next, set in store by the caller.
// patch() needs the sha it just created. Keep it explicit.
func (g *memGit) contents(w http.ResponseWriter, r *http.Request) {
	prefix := "/repos/" + ghOwner + "/" + ghRepo + "/contents/"
	p := strings.TrimPrefix(r.URL.Path, prefix)
	ref := r.URL.Query().Get("ref")
	_, files := g.filesFor(ref)
	if files == nil {
		http.Error(w, `{"message":"Not Found"}`, http.StatusNotFound)
		return
	}
	if b, ok := files[p]; ok && !strings.HasSuffix(p, "/") {
		if strings.Contains(r.Header.Get("Accept"), "raw") {
			w.Write(b)
			return
		}
	}
	var entries []map[string]string
	dir := strings.TrimSuffix(p, "/")
	for path, _ := range files {
		rest, ok := strings.CutPrefix(path, dir+"/")
		if !ok || rest == "" || strings.Contains(rest, "/") {
			continue
		}
		entries = append(entries, map[string]string{"path": path, "name": rest, "type": "file"})
	}
	if entries == nil {
		if _, ok := files[p]; !ok {
			http.Error(w, `{"message":"Not Found"}`, http.StatusNotFound)
			return
		}
	}
	write(w, entries)
}

func (g *memGit) filesFor(ref string) (string, map[string][]byte) {
	if ref == "" || ref == ghBranch {
		c := g.commits[g.head]
		return c.tree, c.files
	}
	if c, ok := g.commits[ref]; ok {
		return c.tree, c.files
	}
	if files, ok := g.trees[ref]; ok {
		return ref, files
	}
	return "", nil
}

func (g *memGit) file(path string) []byte {
	g.mu.Lock()
	defer g.mu.Unlock()
	return append([]byte(nil), g.commits[g.head].files[path]...)
}

func (g *memGit) next(prefix string) string {
	g.seq++
	return fmt.Sprintf("%s%d", prefix, g.seq)
}

func cloneFiles(in map[string][]byte) map[string][]byte {
	out := make(map[string][]byte, len(in))
	for k, v := range in {
		out[k] = append([]byte(nil), v...)
	}
	return out
}

func pathTail(p string) string {
	if i := strings.LastIndex(p, "/"); i >= 0 {
		return p[i+1:]
	}
	return p
}

func write(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}
