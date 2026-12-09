# dsh-mode-model-link

[English](README.md) · **Tiếng Việt**

Một **bundle** DeepSeek Harness gộp "vào plan mode" và "đổi sang model suy nghĩ
sâu" thành một thao tác. Viết cho Web GUI: không phím tắt, không DOM, không client
bundle.

Đã được liệt kê trên [DSH Plugin](https://dsh-plugin.org/). This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information.

![Hai làn plan và build, mỗi làn kèm model của nó: deepseek-v4.1-flash effort max cho plan, effort low cho build, nối bằng /mode](assets/mode-model-link.png)

```
/mode plan    → plan mode  + cặp model suy nghĩ sâu
/mode build   → build mode + cặp model nhanh / rẻ
```

Đổi mode từ bất kỳ đâu khác — chip Plan trong composer, `+ → Plan`, gõ `/plan`
hay `/plan off` — model đi theo luôn, nên hai thứ không bao giờ lệch nhau.
`/mode pin` lấy model đang chọn trong composer và biến nó thành mặc định của mode
đang đứng, ghi thẳng vào profile patch, áp dụng ngay, không cần restart.

## Cài

Ba đường, chi tiết từng bước trong [AGENTS.md](AGENTS.md); bản ngắn:

```text
# agent chạy trong DSH (khuyên dùng)
plugin_manager({ action: "install_bundle",
  target: "git+https://github.com/Lean-Duong/dsh-mode-model-link.git#<commit>" })
```

```powershell
# CLI: cài xong phải thêm "dsh-mode-model-link" vào dsh.profile.bundles
dsh plugin --profile <profile> add "git+https://github.com/Lean-Duong/dsh-mode-model-link.git#<commit>"
```

**GUI:** Plugins → Discover → Custom plugin indexes → thêm
`https://raw.githubusercontent.com/Lean-Duong/dsh-mode-model-link/main/index.json`.

`<commit>` là SHA 40 ký tự ở `versions[0].source.commit` trong index đó — không
dùng `main`. Cài xong restart DSH một lần; row và command chỉ được dựng lúc boot.

## Cấu hình hai đích model

`cordis.patch.yml` đang đặt một cặp ví dụ. Ghi đè từ **profile patch của bạn**,
`$DSH_HOME/profiles/<profile>/cordis.patch.yml`:

```yaml
- id: mode-model-link
  config:
    plan:
      provider: opencode-go
      model: deepseek-v4-pro
      reasoningEffort: high
    build:
      provider: opencode-go
      model: deepseek-v4.1-flash
      reasoningEffort: low
```

`reasoningEffort` không bắt buộc, nhưng phải là effort model đó thật sự khai báo.
Route sai bị `/mode` từ chối trước khi ghi bất cứ thứ gì. Không muốn sửa YAML?
Chọn model trong composer rồi `/mode pin`.

## Lệnh

| Lệnh | Tác dụng |
| --- | --- |
| `/mode` | Đảo plan ↔ build và đổi sang model của mode đó |
| `/mode plan` / `/mode build` | Vào đúng mode đó cùng model của nó |
| `/mode pin` | Lấy model đang chọn làm mặc định cho mode đang đứng |
| `/mode pin plan` / `/mode pin build` | Như trên, chỉ định rõ mode |
| `/mode reset` | Xoá pin, quay về mặc định của bundle |

`/mode`, `/mode plan`, `/mode build` và các lệnh pin đều kiểm route bằng
`ctx.llm.resolveCallConfig` trước khi đổi, nên một dòng config sai không thể đẩy
route chết vào Session log. Mọi thứ được lưu dưới dạng Session event
(`plan/mode`, `model/selection`) — vì thế restart vẫn còn.

## Cách dựng

Chỉ là Host plugin. `cordis.patch.yml` thêm một row idle; plugin đăng ký `/mode`
qua `ctx.commands.register`, nghe `session/event` cho thay đổi `plan/mode` (hoãn
một microtask, vì Session còn đang publish), và dùng `configEditor.edit` cho pin.
Không đụng DOM, không client bundle, không `Shift+Tab`.

`autoPin: true` trong row config là tuỳ chọn: model bạn chọn tay lúc đang ở một
mode sẽ thành mặc định của mode đó.

## Tương thích

`engines.dsh`: `>=0.2.2-rc.1 <0.3.0`. Plugin dùng `commands`,
`sessionProjections`, `agents`, `llm`, `session/event` và service tuỳ chọn
`configEditor`; bản DSH minor mới có thể cần rà lại các surface đó.

## Phát triển

```powershell
npm ci
npm test                          # test/mode.test.mjs, ctx giả lập cordis
node scripts/build-index.mjs       # sinh lại index.json từ git HEAD
node scripts/build-index.mjs --verify
```

`market.json` giữ phần chữ song ngữ mà index công bố; `scripts/build-index.mjs`
gắn version entry với commit phát hành và validate bằng `parseMarketIndex` của
chính DSH.

Ảnh bìa không phải ảnh chụp màn hình: nguồn là `assets/src/hero.html` (dùng token
thương hiệu DeepSeek ở `assets/src/tokens.css`), render ra
`assets/mode-model-link.png` ở 2×. Sửa HTML rồi render lại, đừng sửa PNG.

## Giấy phép

MIT © Lucian Duong
