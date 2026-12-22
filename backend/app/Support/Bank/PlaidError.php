<?php

namespace App\Support\Bank;

use RuntimeException;

/** Plaid answered with an error, or didn't answer. The message is Plaid's code, never a key or token. */
final class PlaidError extends RuntimeException
{
    public const UNREACHABLE = 'UNREACHABLE';

    /** The bank wants the person to sign in again. */
    private const SIGN_IN = ['ITEM_LOGIN_REQUIRED', 'PENDING_DISCONNECT', 'PENDING_EXPIRATION', 'INVALID_CREDENTIALS', 'INVALID_MFA', 'USER_SETUP_REQUIRED', 'ACCESS_NOT_GRANTED', 'NO_ACCOUNTS'];

    /** The connection no longer exists at Plaid. */
    private const GONE = ['ITEM_NOT_FOUND', 'INVALID_ACCESS_TOKEN', 'USER_PERMISSION_REVOKED'];

    private const KEYS = ['INVALID_API_KEYS', 'UNAUTHORIZED_ENVIRONMENT', 'MISSING_FIELDS'];

    public function __construct(public readonly string $plaidCode)
    {
        parent::__construct('Plaid: '.$plaidCode);
    }

    public function needsSignIn(): bool
    {
        return in_array($this->plaidCode, self::SIGN_IN, true);
    }

    public function gone(): bool
    {
        return in_array($this->plaidCode, self::GONE, true);
    }

    /** What to tell staff. */
    public function plain(): string
    {
        return match (true) {
            $this->needsSignIn() => 'The bank wants you to sign in again.',
            $this->gone() => 'The bank connection was ended. Disconnect it here and connect the bank again.',
            in_array($this->plaidCode, self::KEYS, true) => 'Plaid turned down the keys. Check them on the Add-ons page.',
            $this->plaidCode === 'TRANSACTIONS_LIMIT', $this->plaidCode === 'RATE_LIMIT_EXCEEDED' => 'Plaid is busy. Try again in a few minutes.',
            $this->plaidCode === 'INVALID_PRODUCT', $this->plaidCode === 'PRODUCTS_NOT_SUPPORTED' => 'Transactions aren\'t available for this bank or this Plaid account. Turn on the Transactions product in Plaid.',
            default => 'The bank couldn\'t be reached. The CRM tries again by itself in a few hours.',
        };
    }
}
