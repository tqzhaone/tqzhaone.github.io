package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	serveOnly := flag.Bool("serve", false, "只在本机提供管理页，不打开窗口")
	flag.Parse()
	setupLog()

	app, err := newApp("")
	if err != nil {
		log.Printf("启动失败: %v", err)
		os.Exit(1)
	}
	srv := &http.Server{
		Handler:           app.routes(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Printf("打不开本机端口: %v", err)
		os.Exit(1)
	}
	go func() {
		err := srv.Serve(ln)
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("服务中断: %v", err)
		}
	}()
	if err := waitReady(ln.Addr().String()); err != nil {
		log.Printf("管理页没有起来: %v", err)
		os.Exit(1)
	}
	page := "http://" + ln.Addr().String() + "/"
	log.Printf("管理页 %s", page)

	if *serveOnly {
		fmt.Println(page)
		ch := make(chan os.Signal, 1)
		signal.Notify(ch, os.Interrupt, syscall.SIGTERM)
		<-ch
	} else if err := openWindow(page); err != nil {
		log.Printf("窗口没有打开: %v", err)
		os.Exit(1)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}

func waitReady(addr string) error {
	deadline := time.Now().Add(2 * time.Second)
	for {
		conn, err := net.DialTimeout("tcp", addr, 200*time.Millisecond)
		if err == nil {
			conn.Close()
			return nil
		}
		if time.Now().After(deadline) {
			return err
		}
		time.Sleep(20 * time.Millisecond)
	}
}
