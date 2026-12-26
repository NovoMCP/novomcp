import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="[grid-area:main] mx-auto max-w-xl px-6 py-24">
      <h1 className="text-3xl font-semibold">This page does not exist</h1>
      <p className="mt-4 text-fd-muted-foreground">
        It may have moved. Search the docs, or start from the{' '}
        <Link href="/" className="text-fd-primary underline underline-offset-3">
          docs home page
        </Link>
        .
      </p>
    </main>
  );
}
