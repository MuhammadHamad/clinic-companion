import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { BrandMark } from '@/components/BrandMark';
import { useToast } from '@/hooks';

export default function ResetPassword() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isValidSession, setIsValidSession] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  const navigate = useNavigate();
  const { toast } = useToast();

  const clearFieldError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const isStrongPassword = (value: string) => {
    if (!value || value.length < 8) return false;
    const hasLower = /[a-z]/.test(value);
    const hasUpper = /[A-Z]/.test(value);
    const hasNumber = /\d/.test(value);
    const hasSpecial = /[^A-Za-z0-9]/.test(value);
    return hasLower && hasUpper && hasNumber && hasSpecial;
  };

  const renderStatusBadge = (state: 'ok' | 'bad') => {
    return (
      <div
        className={
          state === 'ok'
            ? 'h-6 w-6 rounded-full bg-success/15 text-success flex items-center justify-center ring-1 ring-success/30'
            : 'h-6 w-6 rounded-full bg-destructive/10 text-destructive flex items-center justify-center ring-1 ring-destructive/30'
        }
      >
        {state === 'ok' ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
      </div>
    );
  };

  useEffect(() => {
    const initRecoverySession = async () => {
      try {
        // supabase recovery links can come as:
        // - query param: ?code=... (PKCE)
        // - hash fragment: #access_token=...&refresh_token=...&type=recovery
        const url = new URL(window.location.href);
        const code = url.searchParams.get('code');

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            toast({
              title: 'Invalid or expired link',
              description: error.message,
              variant: 'destructive',
            });
            setIsValidSession(false);
            setIsCheckingSession(false);
            return;
          }
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session) {
          setIsValidSession(true);
        } else {
          toast({
            title: 'Invalid or expired link',
            description: 'Please request a new password reset link.',
            variant: 'destructive',
          });
          setIsValidSession(false);
        }
      } catch {
        toast({
          title: 'Invalid or expired link',
          description: 'Please request a new password reset link.',
          variant: 'destructive',
        });
        setIsValidSession(false);
      } finally {
        setIsCheckingSession(false);
      }
    };

    initRecoverySession();
  }, [toast]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const nextErrors: Record<string, string> = {};

    if (!password) {
      nextErrors.password = 'Enter a new password.';
    } else if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters';
    } else {
      const hasLower = /[a-z]/.test(password);
      const hasUpper = /[A-Z]/.test(password);
      const hasNumber = /\d/.test(password);
      const hasSpecial = /[^A-Za-z0-9]/.test(password);
      if (!hasLower || !hasUpper || !hasNumber || !hasSpecial) {
        nextErrors.password = 'Use a strong password: upper + lower + number + special character';
      }
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Type the password again.';
    } else if (password && password !== confirmPassword) {
      nextErrors.confirmPassword = 'The two passwords are different.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsLoading(true);
    
    try {
      const { error } = await supabase.auth.updateUser({
        password: password,
      });

      if (error) {
        toast({
          title: 'Error',
          description: error.message,
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Password updated!',
          description: 'Your password has been successfully reset.',
        });
        navigate('/login');
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'An unexpected error occurred',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  if (isCheckingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-muted-foreground">Checking your link…</p>
        </div>
      </div>
    );
  }

  if (!isValidSession) {
    return (
      <div className="flex min-h-screen items-start justify-center bg-background px-4 py-10 sm:items-center sm:p-8">
        <div className="w-full max-w-md space-y-7">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
              <BrandMark className="h-6 w-6 text-primary-foreground" />
            </div>
            <p className="font-display text-lg font-semibold text-foreground">Endicode Clinic</p>
          </div>
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">This link no longer works</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              A password link can be used once, and only for a limited time. Ask for a new one from the sign-in page.
            </p>
          </div>
          <Button onClick={() => navigate('/login')} className="h-11 w-full">
            Back to sign in
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-start justify-center bg-background px-4 py-10 sm:items-center sm:p-8">
      <div className="w-full max-w-md space-y-7">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
            <BrandMark className="h-6 w-6 text-primary-foreground" />
          </div>
          <p className="font-display text-lg font-semibold text-foreground">Endicode Clinic</p>
        </div>

        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">Set a new password</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            At least 8 characters, with upper and lower case letters, a number and a symbol.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="password" className="form-label">
              New password
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
              <Input
                id="password"
                autoComplete="new-password"
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'password-error' : undefined}
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError('password');
                }}
                className="pl-10 pr-20"
                disabled={isLoading}
              />

              {password.length > 0 && (
                <div className="absolute right-10 top-1/2 -translate-y-1/2">
                  {renderStatusBadge(isStrongPassword(password) ? 'ok' : 'bad')}
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            {!!errors.password && (
              <p id="password-error" role="alert" className="text-sm font-medium text-destructive">{errors.password}</p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="confirmPassword" className="form-label">
              Type it again
            </label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
              <Input
                id="confirmPassword"
                autoComplete="new-password"
                aria-invalid={!!errors.confirmPassword}
                aria-describedby={errors.confirmPassword ? 'confirmPassword-error' : undefined}
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  clearFieldError('confirmPassword');
                }}
                className="pl-10 pr-20"
                disabled={isLoading}
              />

              {confirmPassword.length > 0 && (
                <div className="absolute right-10 top-1/2 -translate-y-1/2">
                  {renderStatusBadge(isStrongPassword(password) && password === confirmPassword ? 'ok' : 'bad')}
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            {!!errors.confirmPassword && (
              <p id="confirmPassword-error" role="alert" className="text-sm font-medium text-destructive">{errors.confirmPassword}</p>
            )}
          </div>

          <Button type="submit" className="w-full h-11" disabled={isLoading}>
            {isLoading ? (
              <div className="flex items-center gap-2">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                <span>Saving…</span>
              </div>
            ) : (
              'Save new password'
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
