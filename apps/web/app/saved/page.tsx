import { MarketplaceFooter, MarketplaceHeader } from '../components/marketplace';
import { SavedListings } from './SavedListings';

export const metadata = { title: 'Saved listings | Pachi', robots: { index: false } };

export default function SavedPage() {
  return <div className="marketplacePage">
    <MarketplaceHeader active="saved" />
    <main id="main-content" className="publicShell">
      <h1>Saved listings</h1>
      <SavedListings />
    </main>
    <MarketplaceFooter />
  </div>;
}
