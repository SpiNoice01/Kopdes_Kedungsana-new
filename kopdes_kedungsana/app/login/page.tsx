import { LoginForm } from "@/src/features/auth/presentation/login-form";

type LoginPageProps = {
  searchParams: Promise<{ reason?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { reason } = await searchParams;
  const notice =
    reason === "no-role"
      ? "Akun Anda belum diberi jabatan atau sedang dinonaktifkan. Hubungi Superadmin."
      : undefined;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 font-sans">
      <main className="w-full max-w-md">
        <LoginForm notice={notice} />
      </main>
    </div>
  );
}
