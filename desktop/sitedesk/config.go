package main

import (
	"encoding/json"
	"errors"
	"log"
	"os"
	"path/filepath"
)

func configDir() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(base, "TianqiZhao", "SiteDesk"), nil
}

func setupLog() {
	dir, err := configDir()
	if err != nil {
		return
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return
	}
	f, err := os.OpenFile(filepath.Join(dir, "sitedesk.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return
	}
	log.SetOutput(f)
	log.SetFlags(log.LstdFlags)
}

type savedConfig struct {
	Token string `json:"token,omitempty"`
}

func loadConfig(path string) (savedConfig, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return savedConfig{}, nil
		}
		return savedConfig{}, err
	}
	var cfg savedConfig
	if err := json.Unmarshal(b, &cfg); err != nil {
		return savedConfig{}, nil
	}
	return cfg, nil
}

func saveConfig(path string, cfg savedConfig) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	b, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	b = append(b, '\n')
	return os.WriteFile(path, b, 0o600)
}

func removeConfig(path string) error {
	err := os.Remove(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}
