.PHONY: tank-mac

tools/macos/node_modules/.package-lock.json: tools/macos/package.json tools/macos/package-lock.json
	npm ci --prefix tools/macos --no-audit --no-fund

tank-mac: bocage-exhibit shanghai-exhibit tools/macos/node_modules/.package-lock.json ## 构建本机架构的果园防线 Mac App
	$(NODE) tools/macos/build.mjs
