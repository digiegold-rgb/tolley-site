import Link from "next/link";

export default function HousingNotFound() {
  return (
    <main className="housing-container py-8 sm:py-12">
      <section className="housing-hero">
        <h1>Property page unavailable</h1>
        <p className="mt-4 text-lg">Search for the address or ask Jared to check the listing.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/housing/search" className="housing-primary">Find homes</Link>
          <Link href="/housing#ask" className="housing-secondary">Ask Jared</Link>
        </div>
      </section>
    </main>
  );
}
