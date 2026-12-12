# Romeo 每日小任务

入口：`/checkin/`。沿用同仓库的静态网站目录约定，GitHub Pages 发布不需要安装依赖。

## 文件

- `index.html`、`styles.css`：页面和柔和 3D 样式。
- `js/app.js`：五分类任务、备注、耗时打卡、星星日历、趋势和备份。
- `js/store.js`：独立本机存储、记录时间戳、跨设备合并及删除标记。
- `js/sync.js`：仅连接本应用的私有 JSONBin，密钥保存在设备上。
- `assets/`：本项目制作的 3D 图集、人物及主屏幕图标。
- `manifest.webmanifest`、`sw.js`：主屏幕独立窗口、静态资源离线缓存。
- `tests/`：数据模型及模拟云端浏览器检查。

## 同步

Bin ID 为 `6b1cff439ae09061bba958e1`。首次在设备上打开后，点击 Romeo / 头像进入“同步与备份”，选择密钥类型，填写具备读取与更新权限的 JSONBin 密钥。

密钥不随网站发布、不写入备份、不进入 Service Worker 缓存。配置只保存在当前浏览器；iPad 添加到主屏幕后，如系统使用独立存储，需在主屏幕应用里再配置一次。

先保存本机，再同步。启动、回到前台、恢复网络和修改后会尝试同步；打开期间每五分钟检查一次。数据按记录更新时间及设备编号合并，删除通过保留标记同步。JSONBin 无原子比较交换：不同记录可合并，同一记录同时修改时采用较新的记录，极端并发通过写后检查和后续同步收敛；重要记录建议定期导出备份。

云端使用带应用标识和版本的 JSON 包装，浏览器支持时以原生 gzip 压缩数据，不依赖外部库。只接受本应用数据；初始化标记不被视为空白备份覆盖本机数据。接近云端大小上限时停止上传并保留本机记录。

正式版使用上海时区的实际日期。默认只有五分类和固定任务，不包含原型的示例打卡数据；本机存储与原型、Spelling、汉字课堂相互独立。

## 主屏幕

Safari 打开网站 → 分享 → 添加到主屏幕。`apple-touch-icon.png` 为 180px PNG，manifest 另含 192px、512px 图标。图标使用内置 imagegen 原创生成，并按尺寸导出；素材不含文字，系统可自行应用圆角。

## 检查

```sh
node --test checkin/tests/store.test.cjs
python3 checkin/tests/browser.test.py
```

浏览器检查使用已安装的 Python Playwright 与 Chromium，并模拟 JSONBin，不访问真实记录。可用 `CHECKIN_ORIGIN`、`ROMEO_CHROMIUM`、`CHECKIN_QA_DIR` 指定本地服务、现有浏览器及过程文件位置。

修改静态资源后应更新 `sw.js` 中的缓存版本名，以便已安装的主屏幕应用获取新版本。
