import type { ReactElement } from 'react'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { categories, paymentOptions, type ReimbursementForm } from '@/lib/models'
import type { FormErrors } from '@/lib/validation'

interface Props {
  form: ReimbursementForm
  errors: FormErrors
  disabled: boolean
  onChange<K extends Exclude<keyof ReimbursementForm, 'attachments'>>(
    key: K,
    value: ReimbursementForm[K]
  ): void
}

export function ReimbursementFields({ form, errors, disabled, onChange }: Props): ReactElement {
  return (
    <div className="settings-stack">
      <section className="settings-section" aria-labelledby="basic-heading">
        <div className="section-lead">
          <h2 id="basic-heading">基本资料</h2>
          <p>填写支出人和报销类别。</p>
        </div>
        <div className="field-grid">
          <Field data-invalid={Boolean(errors.name)}>
            <FieldLabel htmlFor="person-name">
              姓名<span className="required">*</span>
            </FieldLabel>
            <Input
              id="person-name"
              placeholder="报销人姓名"
              required
              value={form.name}
              disabled={disabled}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'person-name-error' : undefined}
              onChange={(event) => onChange('name', event.target.value)}
            />
            {errors.name && <FieldError id="person-name-error">{errors.name}</FieldError>}
          </Field>
          <Field data-invalid={Boolean(errors.category)}>
            <FieldLabel htmlFor="category">
              类别<span className="required">*</span>
            </FieldLabel>
            <Select
              value={form.category}
              onValueChange={(value) =>
                onChange('category', value as ReimbursementForm['category'])
              }
              disabled={disabled}
              required
            >
              <SelectTrigger
                id="category"
                className="w-full"
                aria-invalid={Boolean(errors.category)}
                aria-describedby={errors.category ? 'category-error' : undefined}
              >
                <SelectValue placeholder="选择类别" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((category) => (
                  <SelectItem key={category} value={category}>
                    {category}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.category && <FieldError id="category-error">{errors.category}</FieldError>}
          </Field>
        </div>
      </section>
      <section className="settings-section" aria-labelledby="payment-heading">
        <div className="section-lead">
          <h2 id="payment-heading">支出信息</h2>
          <p>选择实际付款方式。</p>
        </div>
        <div className="settings-fields">
          <FieldSet className="gap-3">
            <FieldLegend id="payment-label" variant="label" className="mb-2">
              付款方式<span className="required">*</span>
            </FieldLegend>
            <RadioGroup
              className="payment-options"
              aria-labelledby="payment-label"
              aria-invalid={Boolean(errors.payment)}
              aria-describedby={errors.payment ? 'payment-error' : undefined}
              value={form.payment}
              disabled={disabled}
              required
              onValueChange={(value) => onChange('payment', value as ReimbursementForm['payment'])}
            >
              {paymentOptions.map((option, index) => (
                <label className="radio-option" key={option}>
                  <RadioGroupItem value={option} id={`payment-${index}`} />
                  {option}
                </label>
              ))}
            </RadioGroup>
            {errors.payment && <FieldError id="payment-error">{errors.payment}</FieldError>}
            {form.payment === '其他' && (
              <Field className="inline-reveal" data-invalid={Boolean(errors.customPayment)}>
                <FieldLabel htmlFor="custom-payment">
                  自定义付款方式<span className="required">*</span>
                </FieldLabel>
                <Input
                  id="custom-payment"
                  required
                  disabled={disabled}
                  placeholder="填写实际付款方式"
                  value={form.customPayment}
                  aria-invalid={Boolean(errors.customPayment)}
                  aria-describedby={errors.customPayment ? 'custom-payment-error' : undefined}
                  onChange={(event) => onChange('customPayment', event.target.value)}
                />
                {errors.customPayment && (
                  <FieldError id="custom-payment-error">{errors.customPayment}</FieldError>
                )}
              </Field>
            )}
          </FieldSet>
          <Field>
            <FieldLabel htmlFor="purchase-link">
              购买链接<span className="field-optional">选填</span>
            </FieldLabel>
            <Input
              id="purchase-link"
              placeholder="粘贴商品购买链接"
              value={form.purchaseLink}
              disabled={disabled}
              aria-describedby="purchase-link-note"
              onChange={(event) => onChange('purchaseLink', event.target.value)}
            />
            <FieldDescription id="purchase-link-note">
              填写后将应用于所有商品明细。
            </FieldDescription>
          </Field>
        </div>
      </section>
    </div>
  )
}
