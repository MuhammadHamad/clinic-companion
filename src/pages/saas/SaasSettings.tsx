import { useState } from 'react';
import { KeyRound, Mail, Shield } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { formatDay } from '@/lib/format';

const cardClass = 'rounded-xl border border-border bg-card';

/**
 * The platform admin's own account. Only things that really work are shown here; the earlier switches and
 * buttons (notifications, export, maintenance mode) did nothing, so they were removed rather than left to mislead.
 */
export default function SaasSettings() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [isSending, setIsSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const sendPasswordLink = async () => {
    if (!user?.email || isSending) return;
    setIsSending(true);
    try {
      const appUrl = String(import.meta.env.VITE_APP_URL || window.location.origin).replace(/\/+$/, '');
      const { error } = await supabase.auth.resetPasswordForEmail(user.email, { redirectTo: `${appUrl}/reset-password` });
      if (error) throw error;
      setSentTo(user.email);
    } catch (err) {
      toast({
        title: 'Could not send the link',
        description: err instanceof Error ? err.message : 'Check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSending(false);
    }
  };

  const name = `${user?.user_metadata?.first_name || ''} ${user?.user_metadata?.last_name || ''}`.trim();

  return (
    <div className="min-h-screen">
      <Header title="Settings" subtitle="Your platform admin account" />

      <div className="max-w-3xl space-y-4 p-4 sm:p-6">
        <section className={cardClass} aria-labelledby="account-title">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3 sm:px-5">
            <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 id="account-title" className="font-display text-base font-semibold text-foreground">
              Account
            </h2>
          </div>
          <dl className="grid gap-4 px-4 py-4 sm:grid-cols-2 sm:px-5">
            {name && (
              <div>
                <dt className="text-sm text-muted-foreground">Name</dt>
                <dd className="mt-0.5 text-sm font-medium text-foreground">{name}</dd>
              </div>
            )}
            <div>
              <dt className="text-sm text-muted-foreground">Email</dt>
              <dd className="mt-0.5 break-all text-sm font-medium text-foreground">{user?.email || '—'}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Role</dt>
              <dd className="mt-0.5 text-sm font-medium text-foreground">Platform admin: sees and approves every clinic</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Account created</dt>
              <dd className="mt-0.5 text-sm font-medium text-foreground">{user?.created_at ? formatDay(user.created_at, { year: true }) : '—'}</dd>
            </div>
          </dl>
        </section>

        <section className={cardClass} aria-labelledby="password-title">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3 sm:px-5">
            <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 id="password-title" className="font-display text-base font-semibold text-foreground">
              Password
            </h2>
          </div>
          <div className="space-y-3 px-4 py-4 sm:px-5">
            {sentTo ? (
              <p role="status" className="flex items-start gap-2 rounded-lg bg-success/10 px-3 py-2 text-sm text-foreground">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>
                  A link to set a new password is on its way to <span className="font-medium">{sentTo}</span>. Check the spam folder if it has not arrived in a few minutes.
                </span>
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">To change your password, we email you a link that opens a page where you set a new one.</p>
            )}
            <Button variant="outline" onClick={sendPasswordLink} disabled={isSending || !user?.email}>
              {isSending ? 'Sending…' : sentTo ? 'Send the link again' : 'Email me a link'}
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
