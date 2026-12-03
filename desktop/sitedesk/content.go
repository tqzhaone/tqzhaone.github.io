package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

func marshalDoc(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", " ")
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

var (
	slugRE    = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,79}$`)
	dateRE    = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
	reserved  = map[string]bool{"write": true, "tag": true, "tags": true, "feed": true, "page": true, "assets": true, "posts": true, "admin": true}
	imageName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$`)
)

func parseFrontMatter(source string) (map[string]any, string) {
	s := strings.TrimPrefix(source, "\uFEFF")
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.ReplaceAll(s, "\r", "\n")
	if !strings.HasPrefix(s, "---") {
		return map[string]any{}, s
	}
	rest := s[3:]
	if strings.HasPrefix(rest, "\n") {
		rest = rest[1:]
	} else if strings.HasPrefix(rest, " ") || strings.HasPrefix(rest, "\t") {
		if i := strings.IndexByte(rest, '\n'); i >= 0 {
			rest = rest[i+1:]
		}
	} else {
		return map[string]any{}, s
	}
	end := strings.Index(rest, "\n---")
	if end < 0 {
		return map[string]any{}, s
	}
	block := rest[:end]
	body := rest[end+4:]
	if strings.HasPrefix(body, "\n") {
		body = body[1:]
	}
	meta := map[string]any{}
	for _, line := range strings.Split(block, "\n") {
		k, v, ok := strings.Cut(line, ":")
		if !ok || !keyRE.MatchString(k) {
			continue
		}
		meta[k] = parseFMValue(v)
	}
	return meta, body
}

var keyRE = regexp.MustCompile(`^[A-Za-z_][\w-]*$`)

func parseFMValue(value string) any {
	v := strings.TrimSpace(value)
	if v == "" {
		return ""
	}
	if strings.EqualFold(v, "true") || strings.EqualFold(v, "false") {
		return strings.EqualFold(v, "true")
	}
	if numRE.MatchString(v) {
		var n json.Number = json.Number(v)
		if i, err := n.Int64(); err == nil {
			return i
		}
		f, _ := n.Float64()
		return f
	}
	if strings.HasPrefix(v, `"`) || strings.HasPrefix(v, "[") || strings.HasPrefix(v, "{") {
		var out any
		if json.Unmarshal([]byte(v), &out) == nil {
			return out
		}
	}
	if len(v) >= 2 && v[0] == '\'' && v[len(v)-1] == '\'' {
		return strings.ReplaceAll(v[1:len(v)-1], "''", "'")
	}
	return v
}

var numRE = regexp.MustCompile(`^-?\d+(?:\.\d+)?$`)

func stringifyFrontMatter(meta map[string]any, body string) string {
	order := []string{"title", "date", "updated", "tags", "summary", "cover", "pinned", "lang", "draft"}
	lines := []string{"---"}
	for _, key := range order {
		v, ok := meta[key]
		if !ok || v == nil || !keepFM(v) {
			continue
		}
		lines = append(lines, key+": "+formatFM(v))
	}
	lines = append(lines, "---", "")
	text := strings.TrimLeft(body, "\n")
	if !strings.HasSuffix(text, "\n") {
		text += "\n"
	}
	return strings.Join(lines, "\n") + text
}

func keepFM(v any) bool {
	switch t := v.(type) {
	case string:
		return t != ""
	case bool:
		return t
	case []string:
		return len(t) > 0
	case []any:
		return len(t) > 0
	default:
		return true
	}
}

func formatFM(v any) string {
	switch t := v.(type) {
	case bool:
		if t {
			return "true"
		}
		return "false"
	case string:
		if dateRE.MatchString(t) || dateTimeRE.MatchString(t) {
			return t
		}
		b, _ := jsonMarshal(t)
		return string(b)
	default:
		b, err := jsonMarshal(v)
		if err != nil {
			return `""`
		}
		return string(b)
	}
}

var dateTimeRE = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}`)

func jsonMarshal(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return bytes.TrimRight(buf.Bytes(), "\n"), nil
}

func normalizeTags(value any) []string {
	var list []string
	switch t := value.(type) {
	case []string:
		list = t
	case []any:
		for _, item := range t {
			list = append(list, stringifyLoose(item))
		}
	case string:
		list = splitTags(t)
	default:
		if value != nil {
			list = splitTags(stringifyLoose(value))
		}
	}
	seen := map[string]bool{}
	var out []string
	for _, raw := range list {
		tag := strings.TrimPrefix(strings.TrimSpace(raw), "#")
		if utf8.RuneCountInString(tag) > 30 {
			tag = string([]rune(tag)[:30])
		}
		if tag == "" || seen[strings.ToLower(tag)] {
			continue
		}
		seen[strings.ToLower(tag)] = true
		out = append(out, tag)
		if len(out) == 12 {
			break
		}
	}
	return out
}

func splitTags(s string) []string {
	return strings.FieldsFunc(s, func(r rune) bool {
		return r == ',' || r == '，' || r == '、' || r == ';' || r == '；'
	})
}

func stringifyLoose(v any) string {
	switch t := v.(type) {
	case string:
		return t
	default:
		b, _ := jsonMarshal(v)
		return string(b)
	}
}

func metaString(meta map[string]any, key string) string {
	v, ok := meta[key]
	if !ok || v == nil {
		return ""
	}
	s, ok := v.(string)
	if ok {
		return s
	}
	return strings.TrimSpace(stringifyLoose(v))
}

func metaBool(meta map[string]any, key string) bool {
	v, ok := meta[key].(bool)
	return ok && v
}

type postView struct {
	Slug    string   `json:"slug"`
	Title   string   `json:"title"`
	Date    string   `json:"date"`
	Tags    []string `json:"tags"`
	Summary string   `json:"summary,omitempty"`
	Cover   string   `json:"cover,omitempty"`
	Pinned  bool     `json:"pinned,omitempty"`
	Lang    string   `json:"lang,omitempty"`
	Draft   bool     `json:"draft,omitempty"`
	Body    string   `json:"body,omitempty"`
	Images  []string `json:"images,omitempty"`
}

func listPosts(ctx context.Context, c *ghClient) ([]postView, error) {
	tree, err := c.Tree(ctx, ghBranch)
	if err != nil {
		return nil, err
	}
	type files struct {
		md   bool
		imgs []string
	}
	by := map[string]*files{}
	for _, e := range tree {
		m := blogPath.FindStringSubmatch(e.Path)
		if e.Type != "blob" || m == nil {
			continue
		}
		f := by[m[1]]
		if f == nil {
			f = &files{}
			by[m[1]] = f
		}
		if m[2] == "index.md" {
			f.md = true
		} else if isImageName(m[2]) {
			f.imgs = append(f.imgs, m[2])
		}
	}
	var out []postView
	for slug, f := range by {
		if !f.md {
			continue
		}
		raw, err := c.ReadFile(ctx, "site/blog/"+slug+"/index.md", ghBranch)
		if err != nil {
			return nil, err
		}
		meta, _ := parseFrontMatter(string(raw))
		view := postFromMeta(slug, meta)
		sort.Strings(f.imgs)
		view.Images = f.imgs
		out = append(out, view)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Date != out[j].Date {
			return out[i].Date > out[j].Date
		}
		return out[i].Slug < out[j].Slug
	})
	if out == nil {
		out = []postView{}
	}
	return out, nil
}

var blogPath = regexp.MustCompile(`^site/blog/([^/]+)/([^/]+)$`)

func postFromMeta(slug string, meta map[string]any) postView {
	lang := metaString(meta, "lang")
	if lang != "en" {
		lang = ""
	}
	return postView{
		Slug:    slug,
		Title:   metaString(meta, "title"),
		Date:    metaString(meta, "date"),
		Tags:    normalizeTags(meta["tags"]),
		Summary: metaString(meta, "summary"),
		Cover:   metaString(meta, "cover"),
		Pinned:  metaBool(meta, "pinned"),
		Lang:    lang,
		Draft:   metaBool(meta, "draft"),
	}
}

func getPost(ctx context.Context, c *ghClient, slug string) (postView, error) {
	if !validSlug(slug) {
		return postView{}, userError("这篇的网址不对。")
	}
	raw, err := c.ReadFile(ctx, "site/blog/"+slug+"/index.md", ghBranch)
	if err != nil {
		return postView{}, err
	}
	meta, body := parseFrontMatter(string(raw))
	view := postFromMeta(slug, meta)
	view.Body = strings.TrimLeft(body, "\n")
	tree, err := c.Tree(ctx, ghBranch)
	if err != nil {
		return postView{}, err
	}
	prefix := "site/blog/" + slug + "/"
	for _, e := range tree {
		if e.Type == "blob" && strings.HasPrefix(e.Path, prefix) {
			name := strings.TrimPrefix(e.Path, prefix)
			if name != "index.md" && isImageName(name) && !strings.Contains(name, "/") {
				view.Images = append(view.Images, name)
			}
		}
	}
	sort.Strings(view.Images)
	return view, nil
}

func validSlug(slug string) bool {
	return slugRE.MatchString(slug) && !reserved[slug]
}

type postIn struct {
	Slug    string    `json:"slug"`
	IsNew   bool      `json:"isNew"`
	Title   string    `json:"title"`
	Date    string    `json:"date"`
	Tags    string    `json:"tags"`
	Summary string    `json:"summary"`
	Cover   string    `json:"cover"`
	Pinned  bool      `json:"pinned"`
	Lang    string    `json:"lang"`
	Draft   bool      `json:"draft"`
	Body    string    `json:"body"`
	Images  []imageIn `json:"images"`
	Remove  []string  `json:"remove"`
	Now     time.Time `json:"-"`
}

type imageIn struct {
	Name string `json:"name"`
	Data string `json:"data"`
}

func publishPost(ctx context.Context, c *ghClient, in postIn) (commitResult, error) {
	in.Title = strings.TrimSpace(in.Title)
	in.Slug = strings.TrimSpace(in.Slug)
	in.Summary = strings.TrimSpace(in.Summary)
	in.Body = strings.TrimRight(in.Body, " \t\r\n")
	if in.Title == "" {
		return commitResult{}, userError("先写个标题。")
	}
	if utf8.RuneCountInString(in.Title) > 120 {
		return commitResult{}, userError("标题太长了，请收在 120 字以内。")
	}
	if !dateRE.MatchString(in.Date) {
		return commitResult{}, userError("日期不对。")
	}
	if strings.TrimSpace(in.Body) == "" {
		return commitResult{}, userError("正文还是空的。")
	}
	if utf8.RuneCountInString(in.Body) > 200000 {
		return commitResult{}, userError("正文太长了。")
	}
	if !validSlug(in.Slug) {
		return commitResult{}, userError("网址只能用小写字母、数字和连字符，比如 2026-11-26 或 afterglow-notes。")
	}
	if in.IsNew {
		_, err := c.ReadFile(ctx, "site/blog/"+in.Slug+"/index.md", ghBranch)
		if err == nil {
			return commitResult{}, userError("网址 /blog/" + in.Slug + "/ 已经有文章了，换一个。")
		}
		var api *APIError
		if err != nil && (!asAPI(err, &api) || api.Status != 404) {
			return commitResult{}, err
		}
	} else if _, err := c.ReadFile(ctx, "site/blog/"+in.Slug+"/index.md", ghBranch); err != nil {
		return commitResult{}, err
	}
	if utf8.RuneCountInString(in.Summary) > 300 {
		return commitResult{}, userError("摘要请收在 300 字以内。")
	}
	tags := normalizeTags(in.Tags)
	now := in.Now
	if now.IsZero() {
		now = time.Now()
	}
	today := now.Format("2006-01-02")
	meta := map[string]any{"title": in.Title, "date": in.Date, "tags": tags}
	if in.Summary != "" {
		meta["summary"] = in.Summary
	}
	if in.Cover != "" {
		if !isImageName(in.Cover) {
			return commitResult{}, userError("封面的文件名不对。")
		}
		meta["cover"] = in.Cover
	}
	if in.Pinned {
		meta["pinned"] = true
	}
	if in.Lang == "en" {
		meta["lang"] = "en"
	}
	if in.Draft {
		meta["draft"] = true
	}
	if !in.IsNew && in.Date != today {
		meta["updated"] = today
	}
	text := stringifyFrontMatter(meta, in.Body+"\n")
	files := []filePut{{Path: "site/blog/" + in.Slug + "/index.md", Text: text, Textual: true}}
	seen := map[string]bool{}
	for _, img := range in.Images {
		if !isImageName(img.Name) || img.Name == "index.md" {
			return commitResult{}, userError("有一张图片的文件名不能用。")
		}
		if seen[img.Name] {
			continue
		}
		seen[img.Name] = true
		data, ext, err := decodeImage(img.Data)
		if err != nil {
			return commitResult{}, err
		}
		name := img.Name
		if !strings.EqualFold(path.Ext(name), "."+ext) && ext != "jpg" {
			// Keep the name the article already uses. The bytes still have to be an image.
		}
		if ext == "svg" && bytes.Contains(bytes.ToLower(data), []byte("<script")) {
			return commitResult{}, userError("这张图里有不能发布的内容。")
		}
		files = append(files, filePut{Path: "site/blog/" + in.Slug + "/" + name, Data: data})
	}
	var remove []string
	for _, name := range in.Remove {
		if !isImageName(name) || seen[name] {
			continue
		}
		remove = append(remove, "site/blog/"+in.Slug+"/"+name)
	}
	verb := "更新"
	if in.IsNew {
		verb = "发布"
	}
	return c.Commit(ctx, "博客："+verb+"《"+clipRunes(in.Title, 80)+"》", files, remove, nil)
}

func asAPI(err error, dst **APIError) bool {
	return err != nil && errors.As(err, dst)
}

func isImageName(name string) bool {
	if !imageName.MatchString(name) || strings.Contains(name, "..") {
		return false
	}
	switch strings.ToLower(path.Ext(name)) {
	case ".webp", ".jpg", ".jpeg", ".png", ".gif", ".svg", ".avif":
		return true
	default:
		return false
	}
}

func decodeImage(data string) ([]byte, string, error) {
	b, err := decodeB64(data)
	if err != nil {
		return nil, "", userError("有一张图片没有传上来。")
	}
	if len(b) == 0 || len(b) > 15<<20 {
		return nil, "", userError("有一张图片太大或是空的。")
	}
	ext := sniffImage(b)
	if ext == "" {
		return nil, "", userError("有一张图片打不开，换一张试试。")
	}
	if ext == "svg" && bytes.Contains(bytes.ToLower(b), []byte("<script")) {
		return nil, "", userError("这张图里有不能发布的内容。")
	}
	return b, ext, nil
}

func decodeB64(s string) ([]byte, error) {
	s = strings.TrimSpace(s)
	if i := strings.IndexByte(s, ','); i >= 0 && strings.Contains(strings.ToLower(s[:i]), "base64") {
		s = s[i+1:]
	}
	s = strings.Map(func(r rune) rune {
		if r == '\n' || r == '\r' || r == ' ' || r == '\t' {
			return -1
		}
		return r
	}, s)
	if b, err := base64.StdEncoding.DecodeString(s); err == nil {
		return b, nil
	}
	return base64.RawStdEncoding.DecodeString(s)
}

func sniffImage(b []byte) string {
	if len(b) >= 8 && bytes.Equal(b[:8], []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}) {
		return "png"
	}
	if len(b) >= 3 && b[0] == 0xff && b[1] == 0xd8 && b[2] == 0xff {
		return "jpg"
	}
	if len(b) >= 6 && (bytes.HasPrefix(b, []byte("GIF87a")) || bytes.HasPrefix(b, []byte("GIF89a"))) {
		return "gif"
	}
	if len(b) >= 12 && bytes.Equal(b[:4], []byte("RIFF")) && bytes.Equal(b[8:12], []byte("WEBP")) {
		return "webp"
	}
	head := b
	if len(head) > 512 {
		head = head[:512]
	}
	low := bytes.ToLower(bytes.TrimSpace(head))
	if bytes.HasPrefix(low, []byte("<svg")) || bytes.HasPrefix(low, []byte("<?xml")) && bytes.Contains(low, []byte("<svg")) {
		return "svg"
	}
	return ""
}

func clipRunes(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= n {
		return string(r)
	}
	return string(r[:n]) + "…"
}

func deletePost(ctx context.Context, c *ghClient, slug string) (commitResult, error) {
	if !validSlug(slug) {
		return commitResult{}, userError("这篇的网址不对。")
	}
	raw, err := c.ReadFile(ctx, "site/blog/"+slug+"/index.md", ghBranch)
	if err != nil {
		return commitResult{}, err
	}
	meta, _ := parseFrontMatter(string(raw))
	title := metaString(meta, "title")
	if title == "" {
		title = slug
	}
	entries, err := c.ListDir(ctx, "site/blog/"+slug, ghBranch)
	if err != nil {
		return commitResult{}, err
	}
	var remove []string
	for _, e := range entries {
		if e.Type == "file" || e.Type == "blob" {
			remove = append(remove, e.Path)
		}
	}
	return c.Commit(ctx, "博客：删除《"+clipRunes(title, 80)+"》", nil, remove, nil)
}

type newsItem struct {
	ID     string `json:"id"`
	Date   string `json:"date"`
	Kind   string `json:"kind"`
	Text   string `json:"text,omitempty"`
	TextEn string `json:"text_en,omitempty"`
	Link   string `json:"link,omitempty"`
	Image  string `json:"image,omitempty"`
}

func listNews(ctx context.Context, c *ghClient) ([]newsItem, error) {
	return readNews(ctx, c, ghBranch)
}

func readNews(ctx context.Context, c *ghClient, ref string) ([]newsItem, error) {
	b, err := c.ReadFile(ctx, "site/news/news.json", ref)
	if err != nil {
		var api *APIError
		if asAPI(err, &api) && api.Status == 404 {
			return []newsItem{}, nil
		}
		return nil, err
	}
	list, err := decodeList[newsItem](b)
	if err != nil {
		return nil, userError("新闻列表读不出来。")
	}
	return list, nil
}

type newsIn struct {
	ID        string `json:"id"`
	Date      string `json:"date"`
	Kind      string `json:"kind"`
	Text      string `json:"text"`
	TextEn    string `json:"textEn"`
	Link      string `json:"link"`
	ImageData string `json:"imageData"`
	DropImage bool   `json:"dropImage"`
}

func saveNews(ctx context.Context, c *ghClient, in newsIn) (commitResult, error) {
	in.Text = strings.TrimSpace(in.Text)
	in.TextEn = strings.TrimSpace(in.TextEn)
	in.Link = strings.TrimSpace(in.Link)
	if !dateRE.MatchString(in.Date) {
		return commitResult{}, userError("日期不对。")
	}
	if in.Text == "" && in.TextEn == "" {
		return commitResult{}, userError("写点内容再发布。")
	}
	if utf8.RuneCountInString(in.Text) > 2000 || utf8.RuneCountInString(in.TextEn) > 2000 {
		return commitResult{}, userError("这条新闻太长了。")
	}
	if in.Link != "" && !linkRE.MatchString(in.Link) {
		return commitResult{}, userError("链接要以 http:// 或 https:// 开头。")
	}
	switch in.Kind {
	case "paper", "talk", "award", "other":
	default:
		in.Kind = "other"
	}
	current, err := readNews(ctx, c, ghBranch)
	if err != nil {
		return commitResult{}, err
	}
	id := in.ID
	var oldImage string
	editing := false
	if id != "" {
		if !idRE.MatchString(id) {
			return commitResult{}, userError("这条新闻认不出来。")
		}
		for _, item := range current {
			if item.ID == id {
				editing = true
				oldImage = item.Image
			}
		}
		if !editing {
			return commitResult{}, userError("这条新闻已经不在了，刷新后再试。")
		}
	} else {
		id = newID("n-")
	}
	var files []filePut
	var remove []string
	image := oldImage
	if in.ImageData != "" {
		data, ext, err := decodeImage(in.ImageData)
		if err != nil {
			return commitResult{}, err
		}
		if oldImage != "" {
			remove = append(remove, "site/news/"+oldImage)
		}
		image = "img/" + id + "-" + newID("") + "." + ext
		files = append(files, filePut{Path: "site/news/" + image, Data: data})
	} else if in.DropImage && oldImage != "" {
		remove = append(remove, "site/news/"+oldImage)
		image = ""
	}
	item := newsItem{ID: id, Date: in.Date, Kind: in.Kind}
	if in.Text != "" {
		item.Text = in.Text
	}
	if in.TextEn != "" {
		item.TextEn = in.TextEn
	}
	if in.Link != "" {
		item.Link = in.Link
	}
	if image != "" {
		item.Image = image
	}
	verb := "发布"
	if editing {
		verb = "修改"
	}
	plain := in.Text
	if plain == "" {
		plain = in.TextEn
	}
	return c.Commit(ctx, "新闻："+verb+"「"+clipRunes(plainOf(plain), 30)+"」", files, remove, []jsonPut{{
		Path:     "site/news/news.json",
		Fallback: []byte("[]\n"),
		Mutate: func(current []byte) (any, error) {
			list, err := decodeList[newsItem](current)
			if err != nil {
				return nil, userError("新闻列表读不出来，没有改它。")
			}
			list = append(filterNews(list, id), item)
			sortNews(list)
			return list, nil
		},
	}})
}

var (
	linkRE = regexp.MustCompile(`^https?://\S+$`)
	idRE   = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9-]{2,40}$`)
)

func deleteNews(ctx context.Context, c *ghClient, id string) (commitResult, error) {
	if !idRE.MatchString(id) {
		return commitResult{}, userError("这条新闻认不出来。")
	}
	current, err := readNews(ctx, c, ghBranch)
	if err != nil {
		return commitResult{}, err
	}
	var item newsItem
	found := false
	for _, n := range current {
		if n.ID == id {
			item = n
			found = true
		}
	}
	if !found {
		return commitResult{}, userError("这条新闻已经不在了。")
	}
	var remove []string
	if item.Image != "" && safeNewsImage(item.Image) {
		remove = append(remove, "site/news/"+item.Image)
	}
	plain := item.Text
	if plain == "" {
		plain = item.TextEn
	}
	return c.Commit(ctx, "新闻：删除「"+clipRunes(plainOf(plain), 30)+"」", nil, remove, []jsonPut{{
		Path:     "site/news/news.json",
		Fallback: []byte("[]\n"),
		Mutate: func(current []byte) (any, error) {
			list, err := decodeList[newsItem](current)
			if err != nil {
				return nil, userError("新闻列表读不出来，没有改它。")
			}
			return filterNews(list, id), nil
		},
	}})
}

func safeNewsImage(p string) bool {
	return strings.HasPrefix(p, "img/") && isImageName(strings.TrimPrefix(p, "img/")) && !strings.Contains(p, "..")
}

func filterNews(list []newsItem, id string) []newsItem {
	out := make([]newsItem, 0, len(list))
	for _, n := range list {
		if n.ID != id {
			out = append(out, n)
		}
	}
	return out
}

func sortNews(list []newsItem) {
	sort.SliceStable(list, func(i, j int) bool {
		if list[i].Date != list[j].Date {
			return list[i].Date > list[j].Date
		}
		return list[i].ID > list[j].ID
	})
}

func plainOf(s string) string {
	s = regexp.MustCompile(`!\[[^\]]*\]\([^)]*\)`).ReplaceAllString(s, "")
	s = regexp.MustCompile(`\[([^\]]+)\]\([^)]*\)`).ReplaceAllString(s, "$1")
	s = strings.NewReplacer("**", "", "__", "", "`", "", "*", "").Replace(s)
	return strings.Join(strings.Fields(s), " ")
}

type photoItem struct {
	ID        string `json:"id"`
	File      string `json:"file"`
	Thumb     string `json:"thumb,omitempty"`
	W         int    `json:"w,omitempty"`
	H         int    `json:"h,omitempty"`
	Caption   string `json:"caption,omitempty"`
	CaptionEn string `json:"caption_en,omitempty"`
	Place     string `json:"place,omitempty"`
	Date      string `json:"date,omitempty"`
	Album     string `json:"album,omitempty"`
}

func listPhotos(ctx context.Context, c *ghClient) ([]photoItem, error) {
	b, err := c.ReadFile(ctx, "site/photos/photos.json", ghBranch)
	if err != nil {
		var api *APIError
		if asAPI(err, &api) && api.Status == 404 {
			return []photoItem{}, nil
		}
		return nil, err
	}
	list, err := decodeList[photoItem](b)
	if err != nil {
		return nil, userError("照片列表读不出来。")
	}
	return list, nil
}

type photoUp struct {
	ID        string `json:"id"`
	Caption   string `json:"caption"`
	CaptionEn string `json:"captionEn"`
	Place     string `json:"place"`
	Date      string `json:"date"`
	Album     string `json:"album"`
	W         int    `json:"w"`
	H         int    `json:"h"`
	Full      string `json:"full"`
	Thumb     string `json:"thumb"`
}

func uploadPhotos(ctx context.Context, c *ghClient, items []photoUp) (commitResult, error) {
	if len(items) == 0 {
		return commitResult{}, userError("先选照片。")
	}
	if len(items) > 40 {
		return commitResult{}, userError("一次最多上传 40 张。")
	}
	var files []filePut
	made := make([]photoItem, 0, len(items))
	seen := map[string]bool{}
	for _, in := range items {
		if !strings.HasPrefix(in.ID, "p-") || !idRE.MatchString(in.ID) || seen[in.ID] {
			return commitResult{}, userError("有一张照片没有准备好，请重新选。")
		}
		seen[in.ID] = true
		full, fullExt, err := decodeImage(in.Full)
		if err != nil {
			return commitResult{}, err
		}
		thumb, thumbExt, err := decodeImage(in.Thumb)
		if err != nil {
			return commitResult{}, err
		}
		if in.Date != "" && !dateRE.MatchString(in.Date) {
			return commitResult{}, userError("有一张照片的日期不对。")
		}
		item := photoItem{
			ID:    in.ID,
			File:  "img/" + in.ID + "." + fullExt,
			Thumb: "img/" + in.ID + "-s." + thumbExt,
			W:     in.W,
			H:     in.H,
		}
		if item.W < 0 || item.H < 0 || item.W > 20000 || item.H > 20000 {
			return commitResult{}, userError("有一张照片的尺寸不对。")
		}
		item.Caption = clipRunes(strings.TrimSpace(in.Caption), 200)
		item.CaptionEn = clipRunes(strings.TrimSpace(in.CaptionEn), 200)
		item.Place = clipRunes(strings.TrimSpace(in.Place), 80)
		item.Album = clipRunes(strings.TrimSpace(in.Album), 40)
		if in.Date != "" {
			item.Date = in.Date
		}
		files = append(files,
			filePut{Path: "site/photos/" + item.File, Data: full},
			filePut{Path: "site/photos/" + item.Thumb, Data: thumb},
		)
		made = append(made, item)
	}
	return c.Commit(ctx, "照片：上传 "+strconv.Itoa(len(made))+" 张", files, nil, []jsonPut{{
		Path:     "site/photos/photos.json",
		Fallback: []byte("[]\n"),
		Mutate: func(current []byte) (any, error) {
			list, err := decodeList[photoItem](current)
			if err != nil {
				return nil, userError("照片列表读不出来，没有改它。")
			}
			ids := map[string]bool{}
			for _, p := range made {
				ids[p.ID] = true
			}
			kept := make([]photoItem, 0, len(list)+len(made))
			for _, p := range list {
				if !ids[p.ID] {
					kept = append(kept, p)
				}
			}
			kept = append(kept, made...)
			sortPhotos(kept)
			return kept, nil
		},
	}})
}

type photoEdit struct {
	Caption   string `json:"caption"`
	CaptionEn string `json:"captionEn"`
	Place     string `json:"place"`
	Date      string `json:"date"`
	Album     string `json:"album"`
}

func updatePhoto(ctx context.Context, c *ghClient, id string, in photoEdit) (commitResult, error) {
	if !strings.HasPrefix(id, "p-") || !idRE.MatchString(id) {
		return commitResult{}, userError("这张照片认不出来。")
	}
	if in.Date != "" && !dateRE.MatchString(in.Date) {
		return commitResult{}, userError("日期不对。")
	}
	label := clipRunes(firstNonEmpty(in.Caption, in.CaptionEn, id), 30)
	return c.Commit(ctx, "照片：修改「"+label+"」", nil, nil, []jsonPut{{
		Path:     "site/photos/photos.json",
		Fallback: []byte("[]\n"),
		Mutate: func(current []byte) (any, error) {
			list, err := decodeList[photoItem](current)
			if err != nil {
				return nil, userError("照片列表读不出来，没有改它。")
			}
			found := false
			for i := range list {
				if list[i].ID != id {
					continue
				}
				found = true
				list[i].Caption = clipRunes(strings.TrimSpace(in.Caption), 200)
				list[i].CaptionEn = clipRunes(strings.TrimSpace(in.CaptionEn), 200)
				list[i].Place = clipRunes(strings.TrimSpace(in.Place), 80)
				list[i].Album = clipRunes(strings.TrimSpace(in.Album), 40)
				list[i].Date = in.Date
			}
			if !found {
				return nil, userError("这张照片已经不在了，刷新后再试。")
			}
			sortPhotos(list)
			return list, nil
		},
	}})
}

func deletePhoto(ctx context.Context, c *ghClient, id string) (commitResult, error) {
	if !strings.HasPrefix(id, "p-") || !idRE.MatchString(id) {
		return commitResult{}, userError("这张照片认不出来。")
	}
	list, err := listPhotos(ctx, c)
	if err != nil {
		return commitResult{}, err
	}
	var item photoItem
	found := false
	for _, p := range list {
		if p.ID == id {
			item = p
			found = true
		}
	}
	if !found {
		return commitResult{}, userError("这张照片已经不在了。")
	}
	var remove []string
	for _, rel := range []string{item.File, item.Thumb} {
		if rel != "" && safePhotoFile(rel) {
			remove = append(remove, "site/photos/"+rel)
		}
	}
	return c.Commit(ctx, "照片：删除「"+clipRunes(firstNonEmpty(item.Caption, item.CaptionEn, item.ID), 30)+"」", nil, remove, []jsonPut{{
		Path:     "site/photos/photos.json",
		Fallback: []byte("[]\n"),
		Mutate: func(current []byte) (any, error) {
			list, err := decodeList[photoItem](current)
			if err != nil {
				return nil, userError("照片列表读不出来，没有改它。")
			}
			out := make([]photoItem, 0, len(list))
			for _, p := range list {
				if p.ID != id {
					out = append(out, p)
				}
			}
			return out, nil
		},
	}})
}

func safePhotoFile(p string) bool {
	return strings.HasPrefix(p, "img/") && !strings.Contains(p, "..") && isImageName(path.Base(p))
}

func sortPhotos(list []photoItem) {
	sort.SliceStable(list, func(i, j int) bool {
		if list[i].Date != list[j].Date {
			return list[i].Date > list[j].Date
		}
		return list[i].ID > list[j].ID
	})
}

type videoItem struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	File        string `json:"file,omitempty"`
	URL         string `json:"url,omitempty"`
}

func listVideos(ctx context.Context, c *ghClient) ([]videoItem, error) {
	b, err := c.ReadFile(ctx, "site/videos/videos.json", ghBranch)
	if err != nil {
		var api *APIError
		if asAPI(err, &api) && api.Status == 404 {
			return []videoItem{}, nil
		}
		return nil, err
	}
	list, err := decodeList[videoItem](b)
	if err != nil {
		return nil, userError("视频列表读不出来。")
	}
	return list, nil
}

func saveVideo(ctx context.Context, c *ghClient, title, description, rawURL string, file []byte) (commitResult, error) {
	title = strings.TrimSpace(title)
	description = strings.TrimSpace(description)
	rawURL = strings.TrimSpace(rawURL)
	if title == "" {
		return commitResult{}, userError("请填写视频标题。")
	}
	if utf8.RuneCountInString(title) > 160 {
		return commitResult{}, userError("标题太长了。")
	}
	if utf8.RuneCountInString(description) > 2000 {
		return commitResult{}, userError("说明太长了。")
	}
	item := videoItem{ID: newID("v-"), Title: title, Description: description}
	var files []filePut
	if len(file) > 0 {
		if len(file) > 100<<20 {
			return commitResult{}, userError("文件超过 100 MiB，可改用视频直链。")
		}
		ext := sniffVideo(file)
		if ext == "" {
			return commitResult{}, userError("请选择有效的 MP4 或 WebM 文件。")
		}
		item.File = "media/" + item.ID + "." + ext
		files = append(files, filePut{Path: "site/videos/" + item.File, Data: file})
	} else {
		if !strings.HasPrefix(strings.ToLower(rawURL), "https://") {
			return commitResult{}, userError("请填写可直接播放的 HTTPS 视频地址。")
		}
		item.URL = rawURL
	}
	return c.Commit(ctx, "视频：发布「"+clipRunes(title, 40)+"」", files, nil, []jsonPut{{
		Path:     "site/videos/videos.json",
		Fallback: []byte("[]\n"),
		Mutate: func(current []byte) (any, error) {
			list, err := decodeList[videoItem](current)
			if err != nil {
				return nil, userError("视频列表读不出来，没有改它。")
			}
			out := []videoItem{item}
			for _, v := range list {
				if v.ID != item.ID {
					out = append(out, v)
				}
			}
			return out, nil
		},
	}})
}

var videoFileRE = regexp.MustCompile(`^media/[a-z0-9-]+\.(mp4|webm)$`)

func deleteVideo(ctx context.Context, c *ghClient, id string) (commitResult, error) {
	if !strings.HasPrefix(id, "v-") || !idRE.MatchString(id) {
		return commitResult{}, userError("这个视频认不出来。")
	}
	list, err := listVideos(ctx, c)
	if err != nil {
		return commitResult{}, err
	}
	var item videoItem
	found := false
	for _, v := range list {
		if v.ID == id {
			item = v
			found = true
		}
	}
	if !found {
		return commitResult{}, userError("这个视频已经不在了。")
	}
	var remove []string
	if videoFileRE.MatchString(item.File) {
		remove = append(remove, "site/videos/"+item.File)
	}
	return c.Commit(ctx, "视频：删除「"+clipRunes(item.Title, 40)+"」", nil, remove, []jsonPut{{
		Path:     "site/videos/videos.json",
		Fallback: []byte("[]\n"),
		Mutate: func(current []byte) (any, error) {
			list, err := decodeList[videoItem](current)
			if err != nil {
				return nil, userError("视频列表读不出来，没有改它。")
			}
			out := make([]videoItem, 0, len(list))
			for _, v := range list {
				if v.ID != id {
					out = append(out, v)
				}
			}
			return out, nil
		},
	}})
}

func sniffVideo(b []byte) string {
	if len(b) >= 12 && bytes.Contains(b[4:12], []byte("ftyp")) {
		return "mp4"
	}
	if len(b) >= 4 && bytes.Equal(b[:4], []byte{0x1a, 0x45, 0xdf, 0xa3}) {
		return "webm"
	}
	return ""
}

func decodeList[T any](b []byte) ([]T, error) {
	if len(bytes.TrimSpace(b)) == 0 {
		return []T{}, nil
	}
	var list []T
	dec := json.NewDecoder(bytes.NewReader(b))
	if err := dec.Decode(&list); err != nil {
		return nil, err
	}
	if list == nil {
		list = []T{}
	}
	return list, nil
}

func newID(prefix string) string {
	return prefix + strings.ToLower(strconvFormat(time.Now().UnixNano()))
}

func strconvFormat(n int64) string {
	const digits = "0123456789abcdefghijklmnopqrstuvwxyz"
	if n < 0 {
		n = -n
	}
	var buf [16]byte
	i := len(buf)
	for n > 0 {
		i--
		buf[i] = digits[n%36]
		n /= 36
	}
	if i == len(buf) {
		return "0"
	}
	return string(buf[i:])
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func safeMediaPath(p string) bool {
	if p == "" || strings.Contains(p, "\\") || strings.HasPrefix(p, "/") {
		return false
	}
	if path.Clean(p) != p || strings.Contains(p, "..") {
		return false
	}
	switch {
	case strings.HasPrefix(p, "site/blog/"):
	case strings.HasPrefix(p, "site/news/img/"):
	case strings.HasPrefix(p, "site/photos/img/"):
	case strings.HasPrefix(p, "site/videos/media/"):
	default:
		return false
	}
	ext := strings.ToLower(path.Ext(p))
	switch ext {
	case ".webp", ".jpg", ".jpeg", ".png", ".gif", ".svg", ".avif", ".mp4", ".webm":
		return true
	default:
		return false
	}
}

func mediaType(p string) string {
	switch strings.ToLower(path.Ext(p)) {
	case ".webp":
		return "image/webp"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".png":
		return "image/png"
	case ".gif":
		return "image/gif"
	case ".svg":
		return "image/svg+xml"
	case ".avif":
		return "image/avif"
	case ".mp4":
		return "video/mp4"
	case ".webm":
		return "video/webm"
	default:
		return "application/octet-stream"
	}
}
