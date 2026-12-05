<?php

namespace App\Support\Legacy;

/**
 * Checks a password against a hash stored by the legacy CRM, so imported staff and contacts can
 * keep signing in with the passwords they already use. The legacy CRM hashes with PHPass: bcrypt
 * ($2a$/$2y$) when available, otherwise the portable MD5 form ($P$ / $H$).
 */
final class LegacyPassword
{
    private const ITOA64 = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

    public static function supported(?string $hash): bool
    {
        return is_string($hash) && (preg_match('/^\$2[aby]\$\d\d\$[.\/A-Za-z0-9]{53}$/', $hash) === 1
            || preg_match('/^\$[PH]\$[.\/A-Za-z0-9]{31}$/', $hash) === 1);
    }

    public static function verify(string $password, ?string $hash): bool
    {
        if (! self::supported($hash) || strlen($password) > 4096) {
            return false;
        }

        if (str_starts_with($hash, '$2')) {
            return password_verify($password, $hash);
        }

        return hash_equals($hash, self::portable($password, $hash));
    }

    /** PHPass portable hash, reproduced so the result can be compared in constant time. */
    public static function portable(string $password, string $setting): string
    {
        $failure = str_starts_with($setting, '*0') ? '*1' : '*0';
        $countLog2 = strpos(self::ITOA64, $setting[3] ?? '');
        $salt = substr($setting, 4, 8);
        if ($countLog2 === false || $countLog2 < 7 || $countLog2 > 30 || strlen($salt) !== 8) {
            return $failure;
        }

        $count = 1 << $countLog2;
        $hash = md5($salt.$password, true);
        do {
            $hash = md5($hash.$password, true);
        } while (--$count);

        return substr($setting, 0, 12).self::encode64($hash, 16);
    }

    private static function encode64(string $input, int $count): string
    {
        $output = '';
        $i = 0;
        do {
            $value = ord($input[$i++]);
            $output .= self::ITOA64[$value & 0x3F];
            if ($i < $count) {
                $value |= ord($input[$i]) << 8;
            }
            $output .= self::ITOA64[($value >> 6) & 0x3F];
            if ($i++ >= $count) {
                break;
            }
            if ($i < $count) {
                $value |= ord($input[$i]) << 16;
            }
            $output .= self::ITOA64[($value >> 12) & 0x3F];
            if ($i++ >= $count) {
                break;
            }
            $output .= self::ITOA64[($value >> 18) & 0x3F];
        } while ($i < $count);

        return $output;
    }
}
