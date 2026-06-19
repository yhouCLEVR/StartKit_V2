import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Mail,
  Server,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  Send,
} from "lucide-react";

export const Route = createFileRoute("/_app/admin/email-settings")({
  component: EmailSettingsPage,
});

interface EmailConfig {
  activeProvider: "resend" | "smtp" | "none";
  from: string;
  requireEmailVerification: boolean;
  resend: { configured: boolean };
  smtp: {
    configured: boolean;
    host?: string;
    port: string;
    secure: boolean;
    hasAuth: boolean;
  };
}

function ConfigRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 border-b border-border last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm text-right">{children}</span>
    </div>
  );
}

function ProviderConfigCard({ config }: { config: EmailConfig | null }) {
  if (!config) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 justify-center text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading configuration…
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Provider</CardTitle>
        <CardDescription>
          Resolved from env vars in the Convex dashboard. Resend takes
          precedence over SMTP when both are configured.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ConfigRow label="Active provider">
          {config.activeProvider === "none" ? (
            <Badge variant="outline" className="border-amber-500/30 text-amber-600">
              <AlertTriangle className="h-3 w-3 mr-1" /> Not configured
            </Badge>
          ) : (
            <Badge variant="outline" className="border-emerald-500/20 text-emerald-600">
              {config.activeProvider === "resend" ? (
                <Mail className="h-3 w-3 mr-1" />
              ) : (
                <Server className="h-3 w-3 mr-1" />
              )}
              {config.activeProvider === "resend" ? "Resend" : "SMTP"}
            </Badge>
          )}
        </ConfigRow>
        <ConfigRow label="From address">
          <code className="rounded bg-muted px-1 py-0.5 text-xs">{config.from}</code>
        </ConfigRow>
        <ConfigRow label="Resend">
          {config.resend.configured ? "API key set" : "Not configured"}
        </ConfigRow>
        <ConfigRow label="SMTP">
          {config.smtp.configured ? (
            <>
              <code className="rounded bg-muted px-1 py-0.5 text-xs">
                {config.smtp.host}:{config.smtp.port}
              </code>
              {config.smtp.secure && (
                <Badge variant="outline" className="ml-1.5 text-xs py-0">TLS</Badge>
              )}
              {!config.smtp.hasAuth && (
                <Badge variant="outline" className="ml-1.5 text-xs py-0 border-amber-500/30 text-amber-600">
                  No Auth
                </Badge>
              )}
            </>
          ) : (
            "Not configured"
          )}
        </ConfigRow>
        <ConfigRow label="Email verification at signup">
          {config.requireEmailVerification ? "Required" : "Off"}
        </ConfigRow>
        {config.activeProvider === "none" && (
          <p className="text-sm text-muted-foreground mt-3">
            Set <code className="rounded bg-muted px-1 py-0.5 text-xs">RESEND_API_KEY</code> or{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">SMTP_HOST</code> via{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">bunx convex env set</code> to
            enable sending. See the README&apos;s email section for the full setup.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function TestEmailCard({ config }: { config: EmailConfig | null }) {
  const me = useQuery(api.users.getCurrentUser);
  const sendEmail = useMutation(api.email.send.sendEmail);
  const [to, setTo] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [testLogId, setTestLogId] = useState<Id<"emailLogs"> | null>(null);

  // The log updates reactively as processEmail runs: queued → sent/failed.
  const testLog = useQuery(
    api.email.logs.getEmailLog,
    testLogId ? { logId: testLogId } : "skip"
  );

  // Default the recipient to the signed-in admin once loaded
  useEffect(() => {
    if (me?.email) setTo((prev) => prev || me.email!);
  }, [me?.email]);

  async function handleSendTest(e: React.FormEvent) {
    e.preventDefault();
    setSendError("");
    setTestLogId(null);
    setSending(true);
    try {
      const logId = await sendEmail({
        to: to.trim(),
        template: "notification",
        templateData: JSON.stringify({
          name: me?.name ?? "there",
          title: "Test email",
          body: "This is a test email from your app's email settings page. If you're reading this, your provider configuration works.",
        }),
      });
      setTestLogId(logId);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Failed to queue email");
    } finally {
      setSending(false);
    }
  }

  const providerReady = config !== null && config.activeProvider !== "none";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Test connection</CardTitle>
        <CardDescription>
          Sends a real email through the active provider using the built-in
          notification template, and reports the delivery result live.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={handleSendTest} className="flex items-end gap-3">
          <div className="flex-1 space-y-2">
            <Label htmlFor="test-to">Recipient</Label>
            <Input
              id="test-to"
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>
          <Button type="submit" disabled={sending || !to.trim() || !providerReady}>
            {sending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Send className="h-4 w-4 mr-2" />
            )}
            Send test
          </Button>
        </form>

        {!providerReady && config !== null && (
          <p className="text-sm text-muted-foreground">
            Configure a provider first — the test button is disabled until one
            is active.
          </p>
        )}

        {sendError && (
          <p className="text-sm text-destructive">{sendError}</p>
        )}

        {testLog && (
          <div className="rounded-md border border-border p-4 space-y-2">
            <div className="flex items-center gap-2">
              {testLog.status === "queued" && (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                  <span className="text-sm font-medium">Sending…</span>
                </>
              )}
              {testLog.status === "sent" && (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span className="text-sm font-medium">
                    Delivered to the provider
                  </span>
                </>
              )}
              {(testLog.status === "failed" || testLog.status === "bounced") && (
                <>
                  <XCircle className="h-4 w-4 text-red-500" />
                  <span className="text-sm font-medium">Send failed</span>
                </>
              )}
            </div>
            {testLog.status === "sent" && (
              <p className="text-sm text-muted-foreground">
                Sent via <span className="font-medium">{testLog.provider}</span>
                {testLog.providerMessageId && (
                  <>
                    {" "}— message ID{" "}
                    <code className="rounded bg-muted px-1 py-0.5 text-xs">
                      {testLog.providerMessageId}
                    </code>
                  </>
                )}
                . Check the recipient inbox to confirm end-to-end delivery.
              </p>
            )}
            {testLog.error && (
              <p className="text-sm text-destructive break-words">{testLog.error}</p>
            )}
            <p className="text-xs text-muted-foreground">
              Logged in{" "}
              <Link to="/admin/emails" className="underline hover:text-foreground">
                Email Logs
              </Link>{" "}
              like every other send.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function EmailSettingsPage() {
  const getEmailConfig = useAction(api.email.actions.getEmailConfig);
  const [config, setConfig] = useState<EmailConfig | null>(null);

  useEffect(() => {
    let cancelled = false;
    getEmailConfig()
      .then((c) => {
        if (!cancelled) setConfig(c);
      })
      .catch(() => {
        // Config card keeps its loading state; the test card stays disabled.
      });
    return () => {
      cancelled = true;
    };
  }, [getEmailConfig]);

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold">Email Settings</h1>
        <p className="text-muted-foreground">
          Current provider configuration and a live delivery test.
        </p>
      </div>

      <ProviderConfigCard config={config} />
      <TestEmailCard config={config} />
    </div>
  );
}
