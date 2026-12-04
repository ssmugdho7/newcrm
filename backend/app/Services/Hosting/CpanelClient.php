<?php

namespace App\Services\Hosting;

use App\Models\HostingConnection;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

class CpanelClient
{
    public function approvedOrigin(): ?string
    {
        $value = config('hosting.cpanel_origin');

        if (! is_string($value) || $value === '') {
            return null;
        }

        $parts = parse_url($value);
        $host = $parts['host'] ?? '';

        if (($parts['scheme'] ?? null) !== 'https'
            || ! str_contains($host, '.')
            || ! filter_var($host, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME)
            || filter_var($host, FILTER_VALIDATE_IP)
            || ! in_array($parts['port'] ?? 443, [443, 2083], true)
            || ! in_array($parts['path'] ?? '', ['', '/'], true)
            || array_key_exists('user', $parts ?: [])
            || array_key_exists('pass', $parts ?: [])
            || array_key_exists('query', $parts ?: [])
            || array_key_exists('fragment', $parts ?: [])
        ) {
            return null;
        }

        return 'https://'.strtolower($host).(isset($parts['port']) ? ':'.$parts['port'] : '');
    }

    public function domains(HostingConnection $connection): array
    {
        $data = $this->send($connection, 'DomainInfo/list_domains', ['hide_temporary_domains' => 1]);

        abort_unless(is_array($data), 502, 'cPanel returned an invalid domain list.');

        $domains = [];
        foreach ([
            'main_domain' => 'Primary',
            'addon_domains' => 'Addon',
            'sub_domains' => 'Subdomain',
            'parked_domains' => 'Alias',
        ] as $field => $type) {
            foreach ((array) ($data[$field] ?? []) as $name) {
                if (is_string($name) && $name !== '' && ! isset($domains[strtolower($name)])) {
                    $name = strtolower($name);
                    $domains[$name] = ['name' => $name, 'type' => $type];
                }
            }
        }

        return array_values($domains);
    }

    public function mailboxes(HostingConnection $connection): array
    {
        $data = $this->send($connection, 'Email/list_pops_with_disk');

        abort_unless($data === null || is_array($data), 502, 'cPanel returned an invalid mailbox list.');

        return array_values(array_map(
            fn (array $row): array => [
                'address' => (string) $row['email'],
                'usage' => $this->displayDiskSize($row['humandiskused'] ?? null),
                'quota_mb' => is_numeric($row['txtdiskquota'] ?? null) ? (int) $row['txtdiskquota'] : null,
                'quota' => ($row['txtdiskquota'] ?? null) === 'unlimited' || (string) ($row['txtdiskquota'] ?? '') === '0'
                    ? 'Unlimited' : $this->displayDiskSize($row['humandiskquota'] ?? null),
            ],
            array_filter($data ?? [], fn ($row): bool => is_array($row) && $this->validEmail($row['email'] ?? null)),
        ));
    }

    public function forwarders(HostingConnection $connection, string $domain): array
    {
        $data = $this->send($connection, 'Email/list_forwarders', ['domain' => $domain]);

        abort_unless($data === null || is_array($data), 502, 'cPanel returned an invalid forwarder list.');

        return array_values(array_map(
            fn (array $row): array => [
                'address' => $row['dest'],
                'destination' => $row['forward'],
                'editable' => $this->validEmail($row['forward']),
            ],
            array_filter($data ?? [], fn ($row): bool => is_array($row)
                && $this->validEmail($row['dest'] ?? null) && is_string($row['forward'] ?? null)),
        ));
    }

    public function createMailbox(HostingConnection $connection, string $address, string $password, int $quotaMb): void
    {
        $this->send($connection, 'Email/add_pop', $this->mailbox($address) + [
            'password' => $password,
            'quota' => $quotaMb,
            'send_welcome_email' => 0,
        ], sensitive: true);
    }

    public function changePassword(HostingConnection $connection, string $address, string $password): void
    {
        $this->send($connection, 'Email/passwd_pop', $this->mailbox($address) + ['password' => $password], sensitive: true);
    }

    public function updateQuota(HostingConnection $connection, string $address, int $quotaMb): void
    {
        $this->send($connection, 'Email/edit_pop_quota', $this->mailbox($address) + ['quota' => $quotaMb]);
    }

    public function removeMailbox(HostingConnection $connection, string $address): void
    {
        $this->send($connection, 'Email/delete_pop', $this->mailbox($address));
    }

    public function createForwarder(HostingConnection $connection, string $address, string $destination): void
    {
        $mailbox = $this->mailbox($address);
        $this->send($connection, 'Email/add_forwarder', [
            'email' => $address,
            'domain' => $mailbox['domain'],
            'fwdopt' => 'fwd',
            'fwdemail' => $destination,
        ]);
    }

    public function removeForwarder(HostingConnection $connection, string $address, string $destination): void
    {
        $this->send($connection, 'Email/delete_forwarder', ['address' => $address, 'forwarder' => $destination]);
    }

    private function mailbox(string $address): array
    {
        [$user, $domain] = explode('@', $address, 2);

        return ['email' => $user, 'domain' => strtolower($domain)];
    }

    private function validEmail(mixed $email): bool
    {
        return is_string($email) && filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
    }

    private function displayDiskSize(mixed $size): ?string
    {
        return is_string($size) || is_numeric($size) ? (string) $size : null;
    }

    private function send(HostingConnection $connection, string $operation, array $arguments = [], bool $sensitive = false): mixed
    {
        $origin = $this->approvedOrigin();
        abort_unless($origin && $connection->origin === $origin, 503, 'Reconnect the approved cPanel host first.');

        try {
            $request = Http::acceptJson()
                ->withHeaders(['Authorization' => 'cpanel '.$connection->username.':'.$connection->token])
                ->withoutRedirecting()
                ->connectTimeout(3)
                ->timeout(6);

            $url = $origin.'/execute/'.$operation;

            // Keep passwords out of URL and proxy access logs.
            $response = $sensitive ? $request->asForm()->post($url, $arguments) : $request->get($url, $arguments);
        } catch (ConnectionException|DecryptException) {
            abort(502, 'cPanel could not be reached or authenticated.');
        }

        // An upstream failure may echo inputs. Never pass through its body, URI, or exception context.
        abort_unless(
            $response->successful() && in_array($response->json('result.status'), [1, '1'], true),
            502,
            'cPanel rejected the request. Check the connection, hosting permissions, and field values.',
        );

        return $response->json('result.data');
    }
}
