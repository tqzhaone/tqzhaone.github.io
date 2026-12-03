package main

import (
	"embed"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

//go:embed ui
var uiFS embed.FS

var launchBrowser = openBrowser

var tokenRE = regexp.MustCompile(`^[A-Za-z0-9_]{20,}$`)

type app struct {
	mu         sync.RWMutex
	token      string
	configPath string
	apiBase    string
	now        func() time.Time
}

func newApp(configPath string) (*app, error) {
	if configPath == "" {
		dir, err := configDir()
		if err != nil {
			return nil, err
		}
		configPath = filepath.Join(dir, "config.json")
	}
	cfg, err := loadConfig(configPath)
	if err != nil {
		return nil, err
	}
	return &app{token: strings.TrimSpace(cfg.Token), configPath: configPath, now: time.Now}, nil
}

func (a *app) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/session", a.session)
	mux.HandleFunc("POST /api/session", a.login)
	mux.HandleFunc("DELETE /api/session", a.logout)
	mux.HandleFunc("GET /api/posts", a.posts)
	mux.HandleFunc("GET /api/posts/{slug}", a.post)
	mux.HandleFunc("POST /api/posts", a.savePost)
	mux.HandleFunc("DELETE /api/posts/{slug}", a.removePost)
	mux.HandleFunc("GET /api/news", a.news)
	mux.HandleFunc("POST /api/news", a.saveNewsItem)
	mux.HandleFunc("DELETE /api/news/{id}", a.removeNews)
	mux.HandleFunc("GET /api/photos", a.photos)
	mux.HandleFunc("POST /api/photos", a.savePhotos)
	mux.HandleFunc("PUT /api/photos/{id}", a.editPhoto)
	mux.HandleFunc("DELETE /api/photos/{id}", a.removePhoto)
	mux.HandleFunc("GET /api/videos", a.videos)
	mux.HandleFunc("POST /api/videos", a.saveVideoItem)
	mux.HandleFunc("DELETE /api/videos/{id}", a.removeVideo)
	mux.HandleFunc("GET /media", a.media)
	mux.HandleFunc("POST /api/open", a.openExternal)
	sub, err := fs.Sub(uiFS, "ui")
	if err != nil {
		panic(err)
	}
	mux.Handle("/", http.FileServer(http.FS(sub)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !hostOK(r.Host) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'")
		if !originOK(r) || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get("X-Site-Desk") != "1" {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func hostOK(hostport string) bool {
	host := hostport
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		host = h
	}
	return host == "127.0.0.1" || host == "localhost" || host == "::1"
}

func originOK(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	return origin == "http://"+r.Host
}

func (a *app) github() *ghClient {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return newGitHub(a.apiBase, a.token)
}

func (a *app) signedIn(w http.ResponseWriter) (*ghClient, bool) {
	a.mu.RLock()
	token := a.token
	base := a.apiBase
	a.mu.RUnlock()
	if token == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "先连接 GitHub。"})
		return nil, false
	}
	return newGitHub(base, token), true
}

func (a *app) session(w http.ResponseWriter, r *http.Request) {
	a.mu.RLock()
	token := a.token
	a.mu.RUnlock()
	if token == "" {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false})
		return
	}
	ctx, cancel := withTimeout(r.Context(), 12*time.Second)
	defer cancel()
	user, err := newGitHub(a.apiBase, token).User(ctx)
	if err != nil {
		var api *APIError
		if errors.As(err, &api) && api.Status == http.StatusUnauthorized {
			a.clearToken()
			writeJSON(w, http.StatusOK, map[string]any{"ok": false, "error": explainAPI(err)})
			return
		}
		_, msg := publicErr(err)
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "saved": true, "error": msg})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "saved": true, "login": user.Login, "name": user.Name})
}

func (a *app) login(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Token    string `json:"token"`
		Remember bool   `json:"remember"`
		Retry    bool   `json:"retry"`
	}
	if err := readJSON(r, 1<<16, &in); err != nil {
		fail(w, err)
		return
	}
	token := strings.TrimSpace(in.Token)
	if in.Retry {
		a.mu.RLock()
		token = a.token
		a.mu.RUnlock()
	}
	if !tokenRE.MatchString(token) {
		fail(w, userError("这看起来不像 GitHub 密钥：它应该以 github_pat_ 开头，中间没有空格。"))
		return
	}
	ctx, cancel := withTimeout(r.Context(), 20*time.Second)
	defer cancel()
	client := newGitHub(a.apiBase, token)
	user, err := client.User(ctx)
	if err != nil {
		fail(w, err)
		return
	}
	if _, err := client.Head(ctx); err != nil {
		fail(w, err)
		return
	}
	a.mu.Lock()
	a.token = token
	a.mu.Unlock()
	if in.Remember || in.Retry {
		if err := saveConfig(a.configPath, savedConfig{Token: token}); err != nil {
			fail(w, userError("密钥没能记在这台电脑上。"))
			return
		}
	} else if err := removeConfig(a.configPath); err != nil {
		fail(w, userError("没能清掉以前记下的密钥。"))
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "login": user.Login, "name": user.Name})
}

func (a *app) logout(w http.ResponseWriter, r *http.Request) {
	a.clearToken()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (a *app) clearToken() {
	a.mu.Lock()
	a.token = ""
	a.mu.Unlock()
	_ = removeConfig(a.configPath)
}

func (a *app) posts(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	ctx, cancel := withTimeout(r.Context(), 60*time.Second)
	defer cancel()
	items, err := listPosts(ctx, c)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "items": items})
}

func (a *app) post(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	ctx, cancel := withTimeout(r.Context(), 45*time.Second)
	defer cancel()
	item, err := getPost(ctx, c, r.PathValue("slug"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "post": item})
}

func (a *app) savePost(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	var in postIn
	if err := readJSON(r, 48<<20, &in); err != nil {
		fail(w, err)
		return
	}
	in.Slug = strings.TrimSpace(in.Slug)
	if a.now != nil {
		in.Now = a.now()
	}
	ctx, cancel := withTimeout(r.Context(), 4*time.Minute)
	defer cancel()
	res, err := publishPost(ctx, c, in)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "sha": res.SHA, "url": siteURL + "/blog/" + in.Slug + "/"})
}

func (a *app) removePost(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	ctx, cancel := withTimeout(r.Context(), 2*time.Minute)
	defer cancel()
	res, err := deletePost(ctx, c, r.PathValue("slug"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "sha": res.SHA})
}

func (a *app) news(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	ctx, cancel := withTimeout(r.Context(), 30*time.Second)
	defer cancel()
	items, err := listNews(ctx, c)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "items": items})
}

func (a *app) saveNewsItem(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	var in newsIn
	if err := readJSON(r, 20<<20, &in); err != nil {
		fail(w, err)
		return
	}
	ctx, cancel := withTimeout(r.Context(), 3*time.Minute)
	defer cancel()
	res, err := saveNews(ctx, c, in)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "sha": res.SHA, "url": siteURL + "/news/"})
}

func (a *app) removeNews(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	ctx, cancel := withTimeout(r.Context(), 2*time.Minute)
	defer cancel()
	res, err := deleteNews(ctx, c, r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "sha": res.SHA, "url": siteURL + "/news/"})
}

func (a *app) photos(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	ctx, cancel := withTimeout(r.Context(), 30*time.Second)
	defer cancel()
	items, err := listPhotos(ctx, c)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "items": items})
}

func (a *app) savePhotos(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	var in struct {
		Items []photoUp `json:"items"`
	}
	if err := readJSON(r, 80<<20, &in); err != nil {
		fail(w, err)
		return
	}
	ctx, cancel := withTimeout(r.Context(), 6*time.Minute)
	defer cancel()
	res, err := uploadPhotos(ctx, c, in.Items)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "sha": res.SHA, "url": siteURL + "/photos/"})
}

func (a *app) editPhoto(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	var in photoEdit
	if err := readJSON(r, 1<<16, &in); err != nil {
		fail(w, err)
		return
	}
	ctx, cancel := withTimeout(r.Context(), 2*time.Minute)
	defer cancel()
	res, err := updatePhoto(ctx, c, r.PathValue("id"), in)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "sha": res.SHA, "url": siteURL + "/photos/"})
}

func (a *app) removePhoto(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	ctx, cancel := withTimeout(r.Context(), 2*time.Minute)
	defer cancel()
	res, err := deletePhoto(ctx, c, r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "sha": res.SHA})
}

func (a *app) videos(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	ctx, cancel := withTimeout(r.Context(), 30*time.Second)
	defer cancel()
	items, err := listVideos(ctx, c)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "items": items})
}

func (a *app) saveVideoItem(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 105<<20)
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		fail(w, userError("视频没有传上来。超过 100 MiB 时，请改用视频直链。"))
		return
	}
	var data []byte
	file, _, err := r.FormFile("file")
	if err == nil {
		defer file.Close()
		data, err = io.ReadAll(io.LimitReader(file, 100<<20+1))
		if err != nil {
			fail(w, userError("视频没有读完。"))
			return
		}
	}
	ctx, cancel := withTimeout(r.Context(), 10*time.Minute)
	defer cancel()
	res, err := saveVideo(ctx, c, r.FormValue("title"), r.FormValue("description"), r.FormValue("url"), data)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "sha": res.SHA, "url": siteURL + "/videos/"})
}

func (a *app) removeVideo(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	ctx, cancel := withTimeout(r.Context(), 3*time.Minute)
	defer cancel()
	res, err := deleteVideo(ctx, c, r.PathValue("id"))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "sha": res.SHA})
}

func (a *app) media(w http.ResponseWriter, r *http.Request) {
	c, ok := a.signedIn(w)
	if !ok {
		return
	}
	p := r.URL.Query().Get("path")
	if !safeMediaPath(p) {
		fail(w, userError("这个文件不能从这里打开。"))
		return
	}
	ctx, cancel := withTimeout(r.Context(), 60*time.Second)
	defer cancel()
	b, err := c.ReadFile(ctx, p, ghBranch)
	if err != nil {
		fail(w, err)
		return
	}
	w.Header().Set("Content-Type", mediaType(p))
	w.Header().Set("Cache-Control", "private, max-age=300")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(b)
}

func (a *app) openExternal(w http.ResponseWriter, r *http.Request) {
	var in struct {
		URL string `json:"url"`
	}
	if err := readJSON(r, 1<<14, &in); err != nil {
		fail(w, err)
		return
	}
	if !allowedExternal(in.URL) {
		fail(w, userError("这个地址不能从这里打开。"))
		return
	}
	if err := launchBrowser(in.URL); err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "url": in.URL, "error": "没能打开浏览器，请复制地址自己打开。"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func allowedExternal(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Host == "" {
		return false
	}
	switch u.Host {
	case "github.com":
		return u.Path == "/settings/personal-access-tokens" ||
			u.Path == "/settings/personal-access-tokens/new" ||
			u.Path == "/tqzhaone/tqzhaone.github.io" ||
			strings.HasPrefix(u.Path, "/tqzhaone/tqzhaone.github.io/")
	case "tqzhaone.github.io":
		return true
	case "developer.microsoft.com":
		return u.Path == "/microsoft-edge/webview2/" || strings.HasPrefix(u.Path, "/microsoft-edge/webview2/")
	default:
		return false
	}
}

func readJSON(r *http.Request, max int64, dest any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, max)
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(dest); err != nil {
		var too *http.MaxBytesError
		if errors.As(err, &too) {
			return userError("内容太大。")
		}
		return userError("没有看懂提交的内容。")
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}

func fail(w http.ResponseWriter, err error) {
	code, msg := publicErr(err)
	writeJSON(w, code, map[string]string{"error": msg})
}
