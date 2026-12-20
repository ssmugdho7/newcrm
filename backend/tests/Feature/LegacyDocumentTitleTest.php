<?php

namespace Tests\Feature;

use App\Support\Legacy\LegacyImporter;
use ReflectionClass;
use Tests\TestCase;

class LegacyDocumentTitleTest extends TestCase
{
    public function test_the_kind_is_not_repeated_when_the_legacy_prefix_already_names_it(): void
    {
        $importer = (new ReflectionClass(LegacyImporter::class))->newInstanceWithoutConstructor();
        $title = fn (string $kind, string $number): string => (fn () => $this->documentTitle($kind, $number))->call($importer);

        $this->assertSame('Invoice INV-000012', $title('invoice', 'INV-000012'));
        $this->assertSame('Invoice|713-11-26', $title('invoice', 'Invoice|713-11-26'));
        $this->assertSame('Estimate EST-7', $title('estimate', 'EST-7'));
        $this->assertSame('Credit note CN-3', $title('credit_note', 'CN-3'));
        $this->assertSame('ESTIMATE 9', $title('estimate', 'ESTIMATE 9'));
    }
}
