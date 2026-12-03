import { UserButton } from "@clerk/nextjs";

export default function GuardianLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="mx-auto flex max-w-2xl items-center justify-end p-3 md:px-8">
        <UserButton />
      </header>
      {children}
    </>
  );
}
