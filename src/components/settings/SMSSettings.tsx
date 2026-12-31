'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { Skeleton } from '@/components/ui/skeleton';

interface SMSConfig {
  accountSid: string;
  authToken: string;
  phoneNumber: string;
  enabled: boolean;
}

export default function SMSSettings() {
  const [config, setConfig] = useState<SMSConfig>({
    accountSid: '',
    authToken: '',
    phoneNumber: '',
    enabled: false,
  });
  const [testPhone, setTestPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [testLoading, setTestLoading] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    loadSmsSettings();
  }, []);

  const loadSmsSettings = async () => {
    try {
      setIsInitialLoading(true);
      setError(null);
      const response = await fetch('/api/settings/sms');
      if (!response.ok) {
        throw new Error(`Server responded with ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      if (data.success) {
        setConfig({
          accountSid: data.settings.accountSid || '',
          authToken: data.settings.authToken || '',
          phoneNumber: data.settings.phoneNumber || '',
          enabled: Boolean(data.settings.enabled),
        });
      } else {
        throw new Error(data.error || 'Failed to load SMS settings');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load SMS settings';
      setError(message);
      toast({
        title: 'Failed to load SMS settings',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setIsInitialLoading(false);
    }
  };

  const handleSave = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch('/api/settings/sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: config }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to save SMS settings');
      }
      toast({
        title: 'SMS settings saved',
        description: data.message || 'SMS configuration updated.',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save SMS settings';
      setError(message);
      toast({
        title: 'Failed to save SMS settings',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleTest = async () => {
    try {
      setTestLoading(true);
      setError(null);
      const response = await fetch('/api/test-sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: testPhone }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to send test SMS');
      }
      toast({
        title: 'Test SMS sent',
        description: `Sent to ${data.to || testPhone}`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send test SMS';
      setError(message);
      toast({
        title: 'Test SMS failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setTestLoading(false);
    }
  };

  if (isInitialLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card className="p-6">
        <h2 className="text-lg font-semibold mb-4 text-foreground">SMS Configuration</h2>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="sms-enabled">Enable SMS notifications</Label>
            <Switch
              id="sms-enabled"
              checked={config.enabled}
              onCheckedChange={(enabled) => setConfig({ ...config, enabled })}
            />
          </div>

          <div>
            <Label htmlFor="accountSid">Twilio Account SID</Label>
            <Input
              id="accountSid"
              value={config.accountSid}
              onChange={(e) => setConfig({ ...config, accountSid: e.target.value })}
              placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            />
          </div>

          <div>
            <Label htmlFor="authToken">Twilio Auth Token</Label>
            <Input
              id="authToken"
              type="password"
              value={config.authToken}
              onChange={(e) => setConfig({ ...config, authToken: e.target.value })}
              placeholder="Auth token"
            />
          </div>

          <div>
            <Label htmlFor="phoneNumber">Twilio Phone Number</Label>
            <Input
              id="phoneNumber"
              value={config.phoneNumber}
              onChange={(e) => setConfig({ ...config, phoneNumber: e.target.value })}
              placeholder="+14155552671"
            />
          </div>

          <Button onClick={handleSave} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save SMS Settings
          </Button>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="text-lg font-semibold mb-4 text-foreground">Send Test SMS</h2>
        <div className="space-y-4">
          <div>
            <Label htmlFor="testPhone">Recipient Phone Number</Label>
            <Input
              id="testPhone"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="+14155552671"
            />
          </div>
          <Button onClick={handleTest} disabled={testLoading || !testPhone} variant="outline">
            {testLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Send Test SMS
          </Button>
        </div>
      </Card>
    </div>
  );
}
