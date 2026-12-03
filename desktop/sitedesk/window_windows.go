//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"

	"github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

func openBrowser(url string) error {
	return exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}

func openWindow(page string) error {
	data := ""
	if dir, err := configDir(); err == nil {
		data = filepath.Join(dir, "webview")
		_ = os.MkdirAll(data, 0o700)
	}
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		Debug:     true,
		AutoFocus: true,
		DataPath:  data,
		WindowOptions: webview2.WindowOptions{
			Title:  "网站管理",
			Width:  1280,
			Height: 840,
			Center: true,
		},
	})
	if w == nil {
		_ = openBrowser(page)
		warn("没有找到 Edge WebView2，已改用系统浏览器打开。\r\n\r\n" + page + "\r\n\r\n用完后点确定，程序会退出。可以安装 WebView2 后再打开，窗口就会留在程序里：\r\nhttps://developer.microsoft.com/microsoft-edge/webview2/")
		return nil
	}
	defer w.Destroy()
	w.SetSize(1280, 840, webview2.HintNone)
	w.Navigate(page)
	w.Run()
	return nil
}

func warn(text string) {
	body, err := windows.UTF16PtrFromString(text)
	if err != nil {
		return
	}
	title, err := windows.UTF16PtrFromString("网站管理")
	if err != nil {
		return
	}
	_, _ = windows.MessageBox(0, body, title, windows.MB_OK|windows.MB_ICONWARNING)
}
