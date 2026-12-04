<?php

namespace App\Services\Hosting;

use App\Models\HostingConnection;
use Illuminate\Http\Request;

class HostingSetup
{
    public function __construct(private readonly CpanelClient $client) {}

    public function connection(): ?HostingConnection
    {
        $origin = $this->client->approvedOrigin();

        return $origin === null ? null : HostingConnection::whereKey(HostingConnection::CPANEL)->where('origin', $origin)->first();
    }

    public function origin(): ?string
    {
        return $this->client->approvedOrigin();
    }

    public function verify(Request $request): HostingConnection
    {
        $origin = $this->origin();
        abort_if($origin === null, 503, 'Configure the Bluehost cPanel origin on the Laravel server.');

        $input = $request->validate([
            'username' => ['required', 'string', 'max:32', 'regex:/\A[a-zA-Z0-9_]+\z/'],
            'token' => ['required', 'string', 'max:255', 'regex:/\A[a-zA-Z0-9_-]+\z/'],
        ]);
        $candidate = new HostingConnection($input + ['origin' => $origin]);

        return $this->check($candidate);
    }

    public function check(HostingConnection $candidate): HostingConnection
    {
        abort_if($this->client->domains($candidate) === [], 502, 'cPanel did not return any domains for this account.');

        return $candidate;
    }

    public function save(HostingConnection $candidate): void
    {
        HostingConnection::updateOrCreate(['id' => HostingConnection::CPANEL], [
            'origin' => $candidate->origin,
            'username' => $candidate->username,
            'token' => $candidate->token,
        ]);
    }
}
