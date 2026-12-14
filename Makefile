PYTHON ?= python3.13
NODE ?= node
VENV ?= .venv
VENV_PYTHON := $(VENV)/bin/python
PORT ?= 8023

.DEFAULT_GOAL := help
.PHONY: help setup run test test-py test-js check bocage-exhibit shanghai-exhibit

help: ## 显示命令
	@awk 'BEGIN{FS=":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-16s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

$(VENV_PYTHON):
	$(PYTHON) -m venv $(VENV)

setup: $(VENV_PYTHON) ## 创建独立环境并安装依赖
	@if [ -f requirements.txt ]; then $(VENV_PYTHON) -m pip install -r requirements.txt; else echo "本仓库没有 Python 依赖"; fi

run: $(VENV_PYTHON) ## 启动本机服务，默认 PORT=8023
	$(VENV_PYTHON) serve.py --port $(PORT)

test: test-py test-js ## 运行 Python 和 Node 测试

test-py: $(VENV_PYTHON)
	@if [ -d tests ]; then $(VENV_PYTHON) -m unittest discover -s tests -v; else echo "本仓库没有 Python 测试"; fi

test-js:
	@if ls tests/test_*.mjs >/dev/null 2>&1; then $(NODE) --test tests/test_*.mjs; else echo "本仓库没有 Node 测试"; fi

check: test ## 运行测试并检查 Git diff 空白符
	git diff --check

bocage-exhibit: ## 导出诺曼底坦克沙盘与对战
	$(PYTHON) tools/export_bocage.py
shanghai-exhibit: ## 导出淞沪会战 · 苏州河防线
	$(PYTHON) tools/export_shanghai.py

exhibits: bocage-exhibit shanghai-exhibit ## 重新导出全部离线页面

include tools/macos/targets.mk
