<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\HostingConnection;
use App\Services\Hosting\CpanelClient;
use App\Services\Hosting\HostingSetup;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class HostingController extends Controller
{
    public function __construct(private readonly CpanelClient $cpanel, private readonly HostingSetup $setup) {}

    public function connection(): JsonResponse
    {
        $origin = $this->cpanel->approvedOrigin();
        $connection = HostingConnection::find(HostingConnection::CPANEL);
        $connected = $origin !== null && $connection?->origin === $origin;

        return response()->json(['data' => [
            'origin' => $origin,
            'connected' => $connected,
            'username' => $connected ? $connection->username : null,
            'stored_connection' => $connection !== null,
        ]]);
    }

    public function connect(Request $request): JsonResponse
    {
        $this->setup->save($this->setup->verify($request));
        $this->record($request, 'connection.saved');

        return $this->connection();
    }

    public function disconnect(Request $request): Response
    {
        $this->confirmDeletion($request);
        HostingConnection::whereKey(HostingConnection::CPANEL)->delete();
        $this->record($request, 'connection.removed');

        return response()->noContent();
    }

    public function domains(): JsonResponse
    {
        return response()->json(['data' => $this->cpanel->domains($this->currentConnection())]);
    }

    public function mailboxes(): JsonResponse
    {
        return response()->json(['data' => $this->cpanel->mailboxes($this->currentConnection())]);
    }

    public function createMailbox(Request $request): Response
    {
        $input = $request->validate([
            'address' => ['required', 'string', 'max:254', 'email:rfc'],
            'password' => ['required', 'string', 'min:12', 'max:128'],
            'quota_mb' => ['required', 'integer', 'min:0', 'max:1048576'],
        ]);
        $address = $this->safeAddress($input['address']);
        $this->cpanel->createMailbox($this->currentConnection(), $address, $input['password'], (int) $input['quota_mb']);
        $this->record($request, 'mailbox.created', $address);

        return response()->noContent();
    }

    public function changePassword(Request $request): Response
    {
        $input = $request->validate([
            'address' => ['required', 'string', 'max:254', 'email:rfc'],
            'password' => ['required', 'string', 'min:12', 'max:128'],
        ]);
        $address = $this->safeAddress($input['address']);
        $this->cpanel->changePassword($this->currentConnection(), $address, $input['password']);
        $this->record($request, 'mailbox.password_changed', $address);

        return response()->noContent();
    }

    public function updateQuota(Request $request): Response
    {
        $input = $request->validate([
            'address' => ['required', 'string', 'max:254', 'email:rfc'],
            'quota_mb' => ['required', 'integer', 'min:0', 'max:1048576'],
        ]);
        $address = $this->safeAddress($input['address']);
        $this->cpanel->updateQuota($this->currentConnection(), $address, (int) $input['quota_mb']);
        $this->record($request, 'mailbox.quota_updated', $address);

        return response()->noContent();
    }

    public function removeMailbox(Request $request): Response
    {
        $this->confirmDeletion($request);
        $input = $request->validate(['address' => ['required', 'string', 'max:254', 'email:rfc']]);
        $address = $this->safeAddress($input['address']);
        $this->cpanel->removeMailbox($this->currentConnection(), $address);
        $this->record($request, 'mailbox.deleted', $address);

        return response()->noContent();
    }

    public function forwarders(Request $request): JsonResponse
    {
        $input = $request->validate(['domain' => ['required', 'string', 'max:253']]);
        $domain = $this->safeDomain($input['domain']);

        return response()->json(['data' => $this->cpanel->forwarders($this->currentConnection(), $domain)]);
    }

    public function createForwarder(Request $request): Response
    {
        $input = $request->validate([
            'address' => ['required', 'string', 'max:254', 'email:rfc'],
            'destination' => ['required', 'string', 'max:254', 'email:rfc'],
        ]);
        $address = $this->safeAddress($input['address']);
        $destination = $this->safeAddress($input['destination'], 'destination');

        if (strcasecmp($address, $destination) === 0) {
            throw ValidationException::withMessages(['destination' => 'Choose a different destination address.']);
        }

        $this->cpanel->createForwarder($this->currentConnection(), $address, $destination);
        $this->record($request, 'forwarder.created', $address);

        return response()->noContent();
    }

    public function removeForwarder(Request $request): Response
    {
        $this->confirmDeletion($request);
        $input = $request->validate([
            'address' => ['required', 'string', 'max:254', 'email:rfc'],
            'destination' => ['required', 'string', 'max:254', 'email:rfc'],
        ]);
        $address = $this->safeAddress($input['address']);
        $destination = $this->safeAddress($input['destination'], 'destination');
        $this->cpanel->removeForwarder($this->currentConnection(), $address, $destination);
        $this->record($request, 'forwarder.deleted', $address);

        return response()->noContent();
    }

    private function currentConnection(): HostingConnection
    {
        $origin = $this->cpanel->approvedOrigin();
        abort_if($origin === null, 503, 'Configure the Bluehost cPanel origin on the Laravel server.');

        $connection = HostingConnection::find(HostingConnection::CPANEL);
        abort_unless($connection && $connection->origin === $origin, 409, 'Connect this cPanel account before managing it.');

        return $connection;
    }

    private function confirmDeletion(Request $request): void
    {
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to confirm.']);
        }
    }

    private function safeAddress(string $address, string $field = 'address'): string
    {
        // UAPI expects a conventional unquoted mailbox name and a DNS domain.
        if (! preg_match('/\A[a-zA-Z0-9_+.-]+@([^@]+)\z/', $address, $parts)) {
            throw ValidationException::withMessages([$field => 'Enter a standard email address.']);
        }

        $this->safeDomain($parts[1], $field);

        return $address;
    }

    private function safeDomain(string $value, string $field = 'domain'): string
    {
        if (! str_contains($value, '.') || ! filter_var($value, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME)
            || filter_var($value, FILTER_VALIDATE_IP)) {
            throw ValidationException::withMessages([$field => 'Enter a valid domain name.']);
        }

        return strtolower($value);
    }

    private function record(Request $request, string $operation, ?string $address = null): void
    {
        Log::info('CRM hosting '.$operation, [
            'staff_id' => $request->user()->id,
            'address' => $address,
        ]);
    }
}
