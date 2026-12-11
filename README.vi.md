# dsh-model-per-mode

[English](README.md) · **Tiếng Việt**

Một **bundle** DeepSeek Harness gộp "vào plan mode" và "đổi sang model hợp với
mode đó" thành một thao tác — với bao nhiêu chế độ có tên tuỳ bạn khai báo. Phần
Host đứng một mình (lệnh `/mode`); kèm một client bundle tuỳ chọn thêm nút chọn
mode ngay trên thanh tiêu đề phiên chat.

Đã được liệt kê trên [DSH Plugin](https://dsh-plugin.org/). This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information. Trước đây tên là `dsh-mode-model-link` — entry đang được đổi key, link cũ tự redirect.

![Hai làn plan và build, mỗi làn kèm model và effort riêng: Deep plan dùng deepseek-v4-pro effort high, Fast build dùng deepseek-v4.1-flash effort low, nối bằng /mode](assets/model-per-mode.png)

```
/mode                → đảo plan ↔ build, rơi vào mode mặc định của cờ đó
/mode plan-cheap     → plan mode + model plan rẻ
/mode build-strong   → build mode + model build mạnh
/mode list           → liệt kê mọi mode, đánh dấu mặc định / đang dùng
```

Đổi mode từ bất kỳ đâu khác — chip Plan trong composer, `+ → Plan`, gõ `/plan`
hay `/plan off` — model đi theo luôn, nên hai thứ không bao giờ lệch nhau.
`/mode pin` lấy model đang chọn trong composer và biến nó thành mặc định của một
mode, ghi thẳng vào profile patch, áp dụng ngay, không cần restart.

## Dùng nhanh trong chat

Có ba bề mặt, cả ba đều đi qua cùng một Host plugin:

1. **Chip mode trên thanh tiêu đề phiên chat** (cần client bundle). Chip hiện mode
   đang dùng kèm chấm màu — xanh dương là plan, xanh lá là build — bấm vào mở
   popover chia nhóm `plan` / `build`. Mỗi dòng hiện tên mode và bên dưới là model
   mà nó sẽ chuyển sang (`provider/model · effort`); mode đang dùng có `✓`, mode
   mặc định của cờ có nhãn `default`. Bấm một mode là vào đúng cờ plan/build *và*
   đổi model trong cùng một thao tác. `Esc` hoặc bấm ra ngoài để đóng.
2. **`/mode` trong ô chat.** Lệnh cũng nằm trong `+` → Commands, nên profile không
   có client bundle vẫn dùng được.
3. **Settings → Mode & model** (cần client bundle). Cách chỉnh mode không cần sửa
   YAML: mỗi mode có tên hiển thị, provider, model, reasoning effort, nút
   `set default`; `+ Plan mode` / `+ Build mode` để thêm mode mới (tự sinh id),
   `✕` để xoá mode không phải mode cuối của cờ. Mọi thay đổi đều được kiểm tra qua
   `ctx.llm` rồi ghi vào profile patch qua `configEditor`, áp dụng ngay.

Các thao tác hay dùng:

| Bạn muốn | Gõ |
| --- | --- |
| Đảo plan ↔ build, theo model mặc định của mỗi cờ | `/mode` |
| Lượt suy nghĩ rẻ | `/mode plan-cheap` |
| Lượt lập kế hoạch mạnh | `/mode plan-deep` |
| Việc thường, nhanh | `/mode build-fast` |
| Việc thường, mạnh | `/mode build-strong` |
| Xem đang cấu hình những gì | `/mode list` |
| Nhận model vừa chọn trong composer làm mặc định | `/mode pin` |
| Đặt tên dễ đọc cho một mode | `/mode label plan-deep "Suy nghĩ sâu"` |
| Đổi hẳn id của mode | `/mode rename plan-deep brain` |

Đổi mode bằng đường khác cũng kéo model theo: chip **Plan** trong composer, `+` →
**Plan**, `/plan`, `/plan off`. Plugin nghe `session/event` loại `plan/mode` rồi
trỏ model về mode mặc định của cờ đó, nên không có chuyện plan mode mà chạy model
build (hoặc ngược lại).

Vài điểm tương thích nên biết:

- Khi cờ plan/build đổi, model về mode **mặc định** của cờ đó. Nếu phiên đang ở
  một mode có tên cùng cờ thì model được giữ nguyên — muốn đổi trong cùng cờ thì
  gõ `/mode <id>`.
- Phiên sub-agent / worker bị bỏ qua có chủ đích: chúng thừa hưởng route của phiên
  cha và không tự đổi model.
- `autoPin: true` mặc định **tắt**. Cứ để tắt khi đang so sánh model; bật lên thì
  mỗi lần chọn model bằng tay sẽ ghi đè profile patch.
- `/mode pin` và `/mode reset` ghi qua `configEditor`, áp dụng ngay — không cần
  restart. Mọi thứ còn lại chỉ được dựng lúc boot.
- Plugin khác có thể đăng ký widget vào cùng slot thanh tiêu đề. Của ta có
  `id: dsh-model-per-mode`, `order: -20`, nên `dsh-claude-style` và
  `dsh-design-studio` cùng tồn tại bình thường; không chiếm phím tắt nào
  (Shift+Tab vẫn của DSH).

## Cài

Ba đường, chi tiết từng bước trong [AGENTS.md](AGENTS.md); bản ngắn:

```text
# agent chạy trong DSH (khuyên dùng)
plugin_manager({ action: "install_bundle",
  target: "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>" })
```

```powershell
# CLI: cài xong phải thêm "dsh-model-per-mode" vào dsh.profile.bundles
dsh plugin --profile <profile> add "git+https://github.com/Lean-Duong/dsh-model-per-mode.git#<commit>"
```

**GUI:** Plugins → Discover → Custom plugin indexes → thêm
`https://raw.githubusercontent.com/Lean-Duong/dsh-model-per-mode/main/index.json`.

`<commit>` là SHA 40 ký tự ở `versions[0].source.commit` trong index đó — không
dùng `main`. Cài xong restart DSH một lần; row và command chỉ được dựng lúc boot.

## Cấu hình các mode

`cordis.patch.yml` đang đặt bốn mode ví dụ. Ghi đè row đó từ **profile patch của
bạn**, `$DSH_HOME/profiles/<profile>/cordis.patch.yml`:

```yaml
- id: model-per-mode
  config:
    modes:
      plan-deep:
        plan: true            # plan mode
        provider: opencode-go
        model: deepseek-v4-pro
        reasoningEffort: high
      plan-cheap:
        plan: true
        provider: opencode-go
        model: deepseek-v4.1-flash
      build-fast:
        plan: false           # build mode thường
        provider: opencode-go
        model: deepseek-v4.1-flash
        reasoningEffort: low
      build-strong:
        plan: false
        provider: opencode-go
        model: deepseek-v4-pro
        reasoningEffort: low
    defaultPlan: plan-deep    # không bắt buộc; mặc định là mode plan đầu tiên
    defaultBuild: build-fast  # không bắt buộc; mặc định là mode build đầu tiên
```

- **Id đặt tuỳ ý** (chữ, số, `.`, `_`, `-`) và đúng là thứ `/mode <id>` nhận.
  Hai mode plan, năm mode build, hay mỗi cờ một mode đều được.
- **`label`** không bắt buộc, chỉ để hiển thị: nút trên header, `/mode list` và mọi
  câu trả lời hiện nó, còn id vẫn là khoá mà `/mode <id>` và `pin` so khớp. Đặt
  trong YAML, hoặc ngay trong chat: `/mode label <id> "Tên dễ đọc"` (xoá bằng
  `/mode label <id> -`). Đổi hẳn id thì dùng `/mode rename <id> <id-mới>` — mode
  chuyển sang khoá mới, `defaultPlan` / `defaultBuild` đi theo, phần còn lại giữ nguyên.
- **`plan`** xếp mode vào plan mode (`true`) hay build mode thường (`false`).
- **`reasoningEffort`** không bắt buộc, nhưng phải là effort model đó thật sự khai báo.
- **`defaultPlan` / `defaultBuild`** là nơi `/mode` trần và `/plan` trần rơi vào khi
  đổi cờ.
- Route sai bị `/mode` từ chối trước khi ghi bất cứ thứ gì. Không muốn sửa YAML?
  Chọn model trong composer rồi `/mode pin <mode-id>`.

### Nâng cấp từ 1.0

Row hai khoá cũ vẫn chạy — nó được đọc thành hai mode `plan` và `build`:

```yaml
- id: model-per-mode
  config:
    plan:  { provider: p, model: m, reasoningEffort: high }
    build: { provider: p, model: m, reasoningEffort: low }
```

Lần `/mode pin` đầu tiên sẽ chuyển row đó sang dạng `modes`, để file patch chỉ còn
một dạng thay vì hai.

## Lệnh

| Lệnh | Tác dụng |
| --- | --- |
| `/mode` | Đảo plan ↔ build, rơi vào mode mặc định của cờ đó |
| `/mode <mode-id>` | Vào đúng cờ plan/build của mode đó và đổi sang model của nó |
| `/mode plan` / `/mode build` | Viết tắt cho mode mặc định của cờ |
| `/mode list` | Mọi mode, nhóm theo cờ, đánh dấu `default` / `current` |
| `/mode pin [<mode-id>]` | Lấy model đang chọn làm mặc định của mode đó (mặc định: mode đang dùng) |
| `/mode rename <id> <id-mới>` | Đổi id trong profile patch; mặc định đi theo, áp dụng ngay |
| `/mode label <id> <chữ>` | Đặt tên hiển thị cho mode (`-` để xoá); id vẫn dùng để chọn |
| `/mode reset` | Xoá pin, quay về mặc định của bundle |

Mọi lệnh đều kiểm route bằng `ctx.llm.resolveCallConfig` trước khi đổi, nên một
dòng config sai không thể đẩy route chết vào Session log. Mọi thứ được lưu dưới
dạng Session event (`plan/mode`, `model/selection`) — vì thế restart vẫn còn.

## Nút chọn mode và trang Settings (client bundle)

Khi profile nạp client bundle (`dsh.client` trong `package.json`), có thêm hai chỗ:

- **Chip trên thanh tiêu đề phiên chat** — hiện mode đang dùng; bấm vào liệt kê mọi
  mode nhóm theo plan/build, mỗi dòng có tên mode và model nó trỏ tới
  (`provider/model · effort`), `✓` ở mode đang dùng, nhãn `default` ở mode mặc định
  của cờ.
- **Settings → Mode & model** — mỗi cờ một thẻ, mỗi mode một dòng: tên hiển thị,
  provider, model, reasoning effort, `set default`, `✕` xoá. `+ Plan mode` /
  `+ Build mode` thêm mode với id tự sinh (`plan-custom-1`, …). Mọi control ghi qua
  Host plugin, mà Host kiểm tra route bằng `ctx.llm.resolveCallConfig` trước khi
  lưu, nên nhập sai được báo ngay tại chỗ và profile patch không bao giờ bị ghi
  route chết.

Cả hai nửa nói với API JSON nhỏ của plugin:

| Route | Việc |
| --- | --- |
| `GET /dsh-model-per-mode/api/state?session=<id>` | mode (tên, provider, model, effort), mặc định, mode đang dùng |
| `POST /dsh-model-per-mode/api/select` | `{ session, mode }` → áp dụng mode đó |
| `GET /dsh-model-per-mode/api/catalog` | provider kèm model profile này dùng được |
| `POST /dsh-model-per-mode/api/save` | `{ id, provider?, model?, reasoningEffort?, label? }` → đổi route/tên một mode |
| `POST /dsh-model-per-mode/api/add` | `{ plan, provider, model, reasoningEffort? }` → thêm mode, trả về id |
| `POST /dsh-model-per-mode/api/remove` | `{ id }` → xoá mode (từ chối nếu là mode cuối của cờ) |
| `POST /dsh-model-per-mode/api/default` | `{ id, plan }` → đặt làm mặc định của cờ |

Trình duyệt không tự đổi model: nó chỉ nhờ Host plugin, mà Host chạy đúng đường
`applyMode` như `/mode`. Profile không có client bundle chỉ mất cái chip và trang
settings — `/mode` vẫn làm được mọi thứ, và Web GUI vẫn liệt kê nó ở `+` → Commands.

## Cách dựng

Nửa Host là `index.js`: `cordis.patch.yml` thêm một row idle; plugin đăng ký `/mode`
qua `ctx.commands.register`, nghe `session/event` cho thay đổi `plan/mode` (hoãn
một microtask, vì Session còn đang publish), dùng `configEditor.edit` cho mọi lần
ghi config, và chỉ đăng ký các route JSON khi có service `webServer`. Nửa client là
`client.js`, một module viết tay đăng ký hai slot: nút chọn mode
(`conversation.session.header.utilities`) và trang settings (`settings.section`,
order 46, nhãn `Mode & model`).

`autoPin: true` trong row config là tuỳ chọn: model bạn chọn tay lúc đang ở một
mode sẽ thành mặc định của mode đó.

## Tương thích

`engines.dsh`: `>=0.2.2-rc.1 <0.3.0`. Plugin dùng `commands`,
`sessionProjections`, `agents`, `llm`, `session/event` và hai service tuỳ chọn
`configEditor`, `webServer`; client bundle dùng hai slot
`conversation.session.header.utilities` và `settings.section`. Bản DSH minor mới
có thể cần rà lại các surface đó.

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
`assets/model-per-mode.png` ở 2×. Sửa HTML rồi render lại, đừng sửa PNG.

## Giấy phép

MIT © Lucian Duong
