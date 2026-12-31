import type { Metadata } from 'next';
import { PAGE_NOT_AVAILABLE_BODY, PAGE_NOT_AVAILABLE_TITLE } from '@/lib/grants/publicPageText';

export const metadata: Metadata = {
  title: PAGE_NOT_AVAILABLE_TITLE,
  robots: { index: false, follow: false },
};

// Shown for an unknown link, a draft, and a page that has not opened yet.
// The wording is the same for all three, so it reveals nothing about which.
export default function PublicProjectPageNotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center space-y-4 px-4 py-16 sm:px-6">
        <h1 className="text-3xl font-bold text-foreground">{PAGE_NOT_AVAILABLE_TITLE}</h1>
        <p className="text-base leading-relaxed text-foreground">{PAGE_NOT_AVAILABLE_BODY}</p>
      </main>
    </div>
  );
}
