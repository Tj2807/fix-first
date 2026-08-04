import FixFirst from '@/components/FixFirst'
import type { SectorData } from '@/lib/types'
import banking from '@/public/data/banking.json'
import news from '@/public/data/news.json'
import retail from '@/public/data/retail.json'
import travel from '@/public/data/travel.json'

// Imported rather than fetched, so the data is baked into the build. The deployed page
// makes no network call of its own: see the README for why a runtime
// scan of a third party site is not possible.
const SECTORS = [retail, banking, travel, news] as unknown as SectorData[]

export default function Page() {
  return <FixFirst sectors={SECTORS} />
}
