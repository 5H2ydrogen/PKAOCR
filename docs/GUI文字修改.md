# PKAOCR 界面文字与样式

| 修改位置 | 文件 |
|---|---|
| 侧栏名称、程序顶部状态 | `frontend/src/renderer/src/App.tsx` |
| 报销步骤、识别与生成提示 | `frontend/src/renderer/src/pages/Workbench.tsx` |
| 姓名、购买链接、付款方式 | `frontend/src/renderer/src/components/ReimbursementFields.tsx` |
| 附件操作或列表提示 | `frontend/src/renderer/src/components/AttachmentPicker.tsx` |
| 发票字段、类别及表格列名 | `frontend/src/renderer/src/lib/models.ts` |
| 发票核对和表格操作 | `frontend/src/renderer/src/components/InvoiceEditor.tsx` |
| 邮箱页面、提交和重试提示 | `frontend/src/renderer/src/pages/EmailIO.tsx` |
| 主题颜色、字号、间距 | `frontend/src/renderer/src/assets/main.css` |

在 `frontend/` 运行 `npm run dev` 可预览界面。改中文文案时保留字段键和接口值；类别和付款字段还会用于 Python 验证与 Excel 输出。后端验证提示位于 `src/pyocrpka/{validation,models,output,mail}.py`。
