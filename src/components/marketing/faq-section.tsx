import { Disclosure } from '@/components/ui/section'
import { faqs, type FaqItem } from './faq-data'

export { faqs, type FaqItem }

export function FaqSection() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="mx-auto grid max-w-6xl scroll-mt-24 gap-6 px-4 sm:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14"
    >
      <h2 id="faq-heading" className="text-3xl font-semibold tracking-tight">
        Questions
      </h2>
      <div className="border-b border-border">
        {faqs.map((faq) => (
          <Disclosure key={faq.question} title={faq.question}>
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{faq.answer}</p>
          </Disclosure>
        ))}
      </div>
    </section>
  )
}
