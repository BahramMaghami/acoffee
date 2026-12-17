import { createRoot } from 'react-dom/client'
import { ProductForm } from '../../app/admin/products/product-form'
import { ProfileForm, AccountAddressForm, ChangePasswordForm } from '../../app/account/account-forms'
import { ForgotPasswordForm } from '../../app/(auth)/forgot-password/forgot-password-form'
import { ResetPasswordForm } from '../../app/(auth)/reset-password/reset-password-form'
import { RegisterForm } from '../../app/(auth)/register/register-form'
import { AccountPhoneForm } from '../../app/account/account-phone-form'
import { ProductPurchase } from '../../app/shop/[slug]/product-purchase'
import { ProductDetail } from '../../app/shop/[slug]/product-detail'
import { ProductCard } from '../../app/shop/product-card'
import { CartContent } from '../../app/cart/cart-content'
import { PlaceOrderButton } from '../../app/checkout/place-order/place-order-button'
import { SiteHeader } from '../../app/site-header'
import { AdminNav } from '../../app/admin/admin-nav'
import { DiscountForm } from '../../app/admin/discount-generator/discount-form'
import { CodeControls } from '../../app/admin/discount-generator/code-controls'
import { CheckoutSummary } from '../../app/checkout/place-order/checkout-summary'
import { AddressForm } from '../../app/checkout/address/address-form'
import type { StoreProduct } from '../../lib/storefront'
import { PaymentControls } from '../../app/orders/[id]/payment-controls'
import { ManualPaymentForm } from '../../app/admin/orders/manual-payment-form'

const coffee: StoreProduct = { id: 'test-coffee', slug: 'test-coffee', name: 'قهوهٔ آزمون', category: 'blend', categoryLabel: 'ترکیبی', wholesale: false,
  imageUrl: null, description: '', origin: '', weights: [500], roasts: ['medium'], grades: ['standard'], prices: { '500-medium-standard': 150000 },
  skuIds: { '500-medium-standard': 'test-coffee-500' }, availability: { '500-medium-standard': true }, discounts: {}, grindOptions: { '500-medium-standard': ['WHOLE_BEAN', 'GROUND'] } }

declare global {
  interface Window {
    mountFormTest: (kind: string) => void
    formTestMode: 'success' | 'offline' | 'error'
    formTestPayload: unknown
    formTestRoute: string
  }
}
window.formTestMode = 'success'
window.mountFormTest = kind => {
  const root = createRoot(document.getElementById('form-fixture')!)
  if (kind === 'product') root.render(<ProductForm uploadEnabled categories={[{ id: 'wholesale', slug: 'wholesale', name: 'کافه‌ها', defaultWeights: [5000, 10000], defaultRoasts: ['medium', 'medium-dark'], defaultGrades: ['standard', 'vip'], wholesale: true }]} initial={{
    id: 'product-test', expectedUpdatedAt: '2026-10-26T00:00:00.000Z', categoryId: 'wholesale', newCategoryName: '', name: 'قهوهٔ آزمون', weights: [5000, 10000], roasts: ['medium', 'medium-dark'], noRoast: false,
    grades: ['standard', 'vip'], basePrices: { standard: '2000000', vip: '3000000' }, overrides: {}, availability: {}, isActive: true, imagePublicId: null, removeImage: false, confirmRemoved: false,
  }} />)
  else if (kind === 'account') root.render(<div className="account-settings"><div><ProfileForm name="بهرام" email="test@acoffee.test" /><ChangePasswordForm /></div><AccountAddressForm verifiedPhone="09121234567" /></div>)
  else if (kind === 'address') root.render(<AddressForm verifiedPhone="09121234567" recipientName="آزمون" initial={{ province: 'تهران', city: 'تهران', postalCode: '1234567890', addressLine: 'نشانی آزمایشی پلاک ۱۲', phone: '09129999999', alternatePhone: '02112345678' }} />)
  else if (kind === 'unverified-address') root.render(<AccountAddressForm verifiedPhone={null} />)
  else if (kind === 'coupon-admin') root.render(<><AdminNav /><DiscountForm /><section className="coupon-list"><h2>کدهای ساخته‌شده</h2><p dir="ltr">ABCD234567</p><CodeControls id="cm000000000000000000000001" code="ABCD234567" isActive updatedAt="2026-11-06T00:00:00.000Z" /></section></>)
  else if (kind === 'coupon-checkout') root.render(<CheckoutSummary quote={{ checkoutKey: 'b9ec07be-a73b-47d8-b230-7247827c0d28', quoteHash: 'a'.repeat(64), subtotal: 200000, shippingFee: 0, total: 200000 }} initialShippingMethod={null} />)
  else if (kind === 'forgot') root.render(<ForgotPasswordForm enabled />)
  else if (kind === 'payment') root.render(<section className="order-summary"><h1>پرداخت سفارش</h1><p>هزینهٔ ارسال جداگانه دریافت می‌شود.</p><PaymentControls orderId="cm000000000000000000000001" enabled settled={false} active canStart={false} canReprice={false} /></section>)
  else if (kind === 'reprice') root.render(<PaymentControls orderId="cm000000000000000000000001" enabled settled={false} active={false} canStart={false} canReprice />)
  else if (kind === 'manual-payment') root.render(<section className="admin-order-panel"><h1>تسویهٔ سفارش</h1><ManualPaymentForm orderId="cm000000000000000000000001" enabled updatedAt="2026-11-08T10:00:00.000Z" amount={200000} canManual active={false} /></section>)
  else if (kind === 'signup') root.render(<RegisterForm destination="/account" />)
  else if (kind === 'phone') root.render(<AccountPhoneForm phone={null} verifiedAt={null} />)
  else if (kind === 'verified-phone') root.render(<AccountPhoneForm phone="09121234567" verifiedAt="2026-11-03T10:00:00Z" />)
  else if (kind === 'grind' || kind === 'no-grind') {
    const product: StoreProduct = kind === 'grind' ? coffee : { ...coffee, grindOptions: { '500-medium-standard': ['WHOLE_BEAN'] } }
    root.render(<><SiteHeader user={null} /><ProductPurchase product={product} initialWeight={500} /><CartContent products={[product]} /></>)
  }
  else if (kind === 'discount-shop') {
    const discounted: StoreProduct = { ...coffee, weights: [500, 1000], grades: ['standard', 'vip'],
      prices: { '500-medium-standard': 150000, '500-medium-vip': 150000, '1000-medium-standard': 300000, '1000-medium-vip': 400000 },
      originalPrices: { '500-medium-vip': 200000 }, discounts: { '500-medium-vip': 25 },
      skuIds: { '500-medium-standard': 's1', '500-medium-vip': 's2', '1000-medium-standard': 's3', '1000-medium-vip': 's4' },
      availability: { '500-medium-standard': true, '500-medium-vip': true, '1000-medium-standard': true, '1000-medium-vip': true } }
    root.render(<><div className="product-grid"><ProductCard product={discounted} /></div><ProductDetail product={discounted} initialSelection={{ weight: 500, roast: 'medium', grade: 'vip' }}><h1>{discounted.name}</h1></ProductDetail></>)
  }
  else if (kind === 'delivery' || kind === 'return-delivery') root.render(<aside className="order-summary"><PlaceOrderButton checkoutKey="b9ec07be-a73b-47d8-b230-7247827c0d28" quoteHash={'a'.repeat(64)} initialShippingMethod={kind === 'return-delivery' ? 'TIPAX' : null} /></aside>)
  else root.render(<ResetPasswordForm token={'a'.repeat(43)} />)
}
