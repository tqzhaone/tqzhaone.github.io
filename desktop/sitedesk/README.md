# 网站管理（Windows）

在自己的电脑上改 [tqzhaone.github.io](https://tqzhaone.github.io) 的博客、新闻、照片和视频。不用打开网站上的管理后台。

能改的和后台一样：写文章（贴图、拖图、边写边预览）、发新闻、上传照片、发布视频。点发布之后，程序往仓库 `tqzhaone/tqzhaone.github.io` 的 `main` 分支提交一次，GitHub Actions 大约一分钟后把页面发到网站上。

首页上的字、论文列表、趣味页面不在这个程序里改，还是改仓库里的文件，见仓库根目录的 README。

## 打开

1. 从仓库的 [Releases](https://github.com/tqzhaone/tqzhaone.github.io/releases) 下载 `SiteDesk.exe`。一个文件，不用安装。
2. 双击。Windows 第一次可能会说「未知发布者」或「Windows 已保护你的电脑」，点「更多信息」，再点「仍要运行」。这是因为程序没有买代码签名。
3. 窗口打不开、只跳出浏览器时，说明这台电脑没有 Edge WebView2。Windows 10 和 11 一般已经有了。没有的话到微软的页面安装一次：<https://developer.microsoft.com/microsoft-edge/webview2/> ，然后重新双击。

## 密钥（只做一次）

程序用一把 GitHub 细粒度密钥改仓库，和网站后台是同一把用法。

1. 打开 <https://github.com/settings/personal-access-tokens/new> 。
2. Token name 填「网站管理」，Expiration 选个期限，比如一年。
3. Repository access 选 **Only select repositories**，只勾 **tqzhaone.github.io**。
4. Permissions → Repository permissions → **Contents** 选 **Read and write**，其他不用动。
5. Generate token，把 `github_pat_` 开头的那串粘贴进程序。

勾了「在这台电脑上记住」之后，密钥写在：

`%AppData%\TianqiZhao\SiteDesk\config.json`

不要把这个文件发给别人，也不要放进仓库。公用电脑上不要勾记住，用完点左下角「退出」。怀疑泄露时，到 <https://github.com/settings/personal-access-tokens> 删掉这把密钥，再生成一把。

写到一半的文章存在这台电脑上（关掉窗口还在），图片也在。草稿不会上传，直到点发布。

## 自己编译

电脑上装了 Go 1.22 或更新的版本时，在这个目录执行：

```
go build -ldflags "-H=windowsgui -s -w" -o SiteDesk.exe .
```

在 Linux 或 macOS 上交叉编译 Windows 程序：

```
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -ldflags "-H=windowsgui -s -w" -o SiteDesk.exe .
```

预览用的 `ui/blog-render.js` 必须和网站的 `site/assets/js/blog-render.js` 是同一份。网站那边改了排版，把文件复制过来再编译。
