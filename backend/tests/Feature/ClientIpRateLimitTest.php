<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** The sign-in rate limits must count each visitor, not the Next.js server that relays them. */
class ClientIpRateLimitTest extends TestCase
{
    use RefreshDatabase;

    private const SECRET = 'test-proxy-secret-0123456789abcdef';

    protected function setUp(): void
    {
        parent::setUp();
        config(['crm.proxy_secret' => self::SECRET]);
    }

    private function forgot(int $i, array $headers): int
    {
        return $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.5'])
            ->postJson('/api/v1/auth/forgot-password', ['email' => "visitor{$i}@example.test", 'area' => 'customer'], $headers)
            ->status();
    }

    public function test_one_visitor_hitting_the_limit_does_not_block_other_visitors_behind_the_same_frontend(): void
    {
        $attacker = ['X-CRM-Proxy-Secret' => self::SECRET, 'X-CRM-Client-IP' => '203.0.113.9'];
        for ($i = 0; $i < 30; $i++) {
            $this->assertSame(202, $this->forgot($i, $attacker));
        }
        $this->assertSame(429, $this->forgot(30, $attacker));

        $neighbour = ['X-CRM-Proxy-Secret' => self::SECRET, 'X-CRM-Client-IP' => '2001:db8::7'];
        $this->assertSame(202, $this->forgot(31, $neighbour));
    }

    public function test_a_forwarded_ip_without_the_secret_is_ignored(): void
    {
        for ($i = 0; $i < 30; $i++) {
            $this->assertSame(202, $this->forgot($i, ['X-CRM-Client-IP' => "198.51.100.{$i}"]));
        }

        // Rotating the claimed IP does not help a direct caller: every request is counted against its real address.
        $this->assertSame(429, $this->forgot(30, ['X-CRM-Client-IP' => '198.51.100.200', 'X-CRM-Proxy-Secret' => 'wrong']));
    }

    public function test_forwarding_is_off_when_no_secret_is_configured(): void
    {
        config(['crm.proxy_secret' => '']);
        for ($i = 0; $i < 30; $i++) {
            $this->forgot($i, ['X-CRM-Proxy-Secret' => '', 'X-CRM-Client-IP' => "198.51.100.{$i}"]);
        }

        $this->assertSame(429, $this->forgot(30, ['X-CRM-Proxy-Secret' => '', 'X-CRM-Client-IP' => '198.51.100.250']));
    }

    public function test_an_invalid_forwarded_ip_falls_back_to_the_real_address(): void
    {
        for ($i = 0; $i < 30; $i++) {
            $this->assertSame(202, $this->forgot($i, ['X-CRM-Proxy-Secret' => self::SECRET, 'X-CRM-Client-IP' => "bogus-{$i}"]));
        }

        $this->assertSame(429, $this->forgot(30, ['X-CRM-Proxy-Secret' => self::SECRET, 'X-CRM-Client-IP' => 'bogus-x']));
    }
}
