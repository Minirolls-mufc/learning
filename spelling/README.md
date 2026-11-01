# Romeo Spelling

静态网页入口为 `index.html`，样式在 `styles.css`，功能模块在 `js/`。
`curriculum.json` 保存管理词表，`scripts/` 保存维护脚本和测试。

## 本地试用

在项目上级目录启动静态服务器，然后访问：

```text
http://127.0.0.1:8766/spelling/?preview=1
```

`preview=1` 仅在本机地址生效，使用独立 IndexedDB 和本地课程词表，禁止正式云端上传和恢复。
普通网址仍按原规则使用正式数据。

## 学习划分

- 划分工具：在字母间画竖线或斜线，点击已有分隔可移除。
- 标记工具：圈画只在本轮学习的内存中保留，不进入数据库、备份或云端。
- 学生划分独立存于 `appState/studentSplits`，按标准化单词去重，不修改管理词表中的 `/`。
- 空边界数组表示学生明确选择不拆分，没有记录表示尚未操作。
- 本地记录为 `{b: [字母边界], t: ISO时间}`，云端压缩为 `[毫秒时间戳, ...字母边界]`。
- 每次划分先写本地，切词或退出时尝试同步。启动恢复保留更新的本地划分；手动恢复和导入按所选备份覆盖。
- 待上传记录只在匹配上传快照后清除，上传期间的新修改继续保留。

## 测试

```sh
node --test scripts/student-splits.test.cjs
node scripts/merge-curriculum.test.mjs
node scripts/learning-browser.test.cjs
```

浏览器测试需要已有 Playwright 与 Chromium、本地服务器。可用 `ROMEO_PLAYWRIGHT_PATH`、
`ROMEO_CHROMIUM`、`ROMEO_TEST_ORIGIN` 指定已有依赖和服务地址，
`ROMEO_QA_DIR` 指定截图目录。默认产物写入系统临时目录。
测试通过拦截 JSONBin 请求验证同步，不访问正式云端数据。
