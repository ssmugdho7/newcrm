<?php

namespace App\Support;

use DOMDocument;
use DOMElement;
use DOMNode;

/**
 * Allow-list HTML cleaner for rich text that is shown to other people (knowledge base articles,
 * announcements). Keeps headings, paragraphs, lists, emphasis, tables, links, https images and
 * YouTube or Vimeo embeds. Everything else is unwrapped to its text; scripts, styles and event
 * handlers are dropped. Run it on every write, so stored HTML is always safe to render.
 */
final class SafeHtml
{
    /** Allowed tags and the attributes each keeps. */
    private const TAGS = [
        'p' => [], 'br' => [], 'hr' => [], 'h2' => [], 'h3' => [], 'h4' => [],
        'strong' => [], 'em' => [], 'u' => [], 's' => [], 'sub' => [], 'sup' => [], 'code' => [], 'pre' => [], 'blockquote' => [],
        'ul' => [], 'ol' => [], 'li' => [],
        'table' => [], 'thead' => [], 'tbody' => [], 'tr' => [], 'th' => ['colspan', 'rowspan'], 'td' => ['colspan', 'rowspan'],
        'a' => ['href', 'title'], 'img' => ['src', 'alt', 'width', 'height'], 'iframe' => ['src', 'title'],
    ];

    /** Tags renamed to an allowed one. */
    private const RENAME = ['b' => 'strong', 'i' => 'em', 'strike' => 's', 'del' => 's', 'h1' => 'h2', 'h5' => 'h4', 'h6' => 'h4'];

    /** Tags removed together with their content. */
    private const DROP = ['script', 'style', 'noscript', 'template', 'object', 'embed', 'form', 'input', 'button', 'select', 'textarea', 'svg', 'math', 'head', 'title', 'meta', 'link', 'base', 'video', 'audio', 'canvas'];

    /**
     * Extra tags and attributes for formatted contracts and proposals ("document" mode), so pasted
     * contracts keep their layout: spans and divs, alignment, table widths and a safe set of inline
     * styles. Embeds are not allowed in documents.
     */
    private const DOCUMENT_TAGS = ['span' => [], 'div' => [], 'colgroup' => [], 'col' => ['span', 'width'], 'tfoot' => [], 'caption' => []];

    private const DOCUMENT_ATTRIBUTES = ['style', 'align', 'width', 'height', 'valign', 'border', 'cellpadding', 'cellspacing'];

    /** Inline style properties kept in documents. Values must match DOCUMENT_STYLE_VALUE. */
    private const DOCUMENT_STYLES = [
        'text-align', 'vertical-align', 'font-weight', 'font-style', 'font-size', 'font-family', 'text-decoration', 'text-transform', 'line-height', 'letter-spacing',
        'color', 'background-color', 'width', 'max-width', 'min-width', 'height', 'max-height', 'display', 'float', 'clear', 'white-space',
        'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-color', 'border-style', 'border-width', 'border-collapse', 'border-spacing', 'border-radius',
        'list-style-type', 'page-break-before', 'page-break-after', 'page-break-inside', 'break-before', 'break-after', 'break-inside',
    ];

    /** Plain CSS values only: words, numbers with units, #colours and rgb()/rgba(); never url(), expression() or escapes. */
    private const DOCUMENT_STYLE_VALUE = '/^(?:[a-z-]+|#[0-9a-f]{3,8}|-?\d{1,4}(?:\.\d{1,3})?(?:px|pt|em|rem|%|cm|mm|in|vw)?|rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*(?:,\s*(?:0|1|0?\.\d{1,3})\s*)?\)|"[a-z0-9 -]{1,40}"|\x27[a-z0-9 -]{1,40}\x27|,|\s)+$/i';

    /** Video players that may be embedded. */
    private const EMBED_HOSTS = ['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com'];

    /** Contract and proposal HTML: the article rules plus layout (see DOCUMENT_TAGS) and inline data: images. */
    public static function document(?string $html): string
    {
        return self::clean($html, true);
    }

    public static function clean(?string $html, bool $layout = false): string
    {
        $html = trim((string) $html);
        if ($html === '') {
            return '';
        }

        $document = new DOMDocument('1.0', 'UTF-8');
        $previous = libxml_use_internal_errors(true);
        $document->loadHTML('<?xml encoding="UTF-8"?><!DOCTYPE html><html><body><div id="safe-html-root">'.$html.'</div></body></html>', LIBXML_NONET | LIBXML_NOBLANKS);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        $root = $document->getElementById('safe-html-root');
        if (! $root instanceof DOMElement) {
            return '';
        }
        self::cleanChildren($root, $layout);

        $out = '';
        foreach ($root->childNodes as $child) {
            $out .= $document->saveHTML($child);
        }

        return trim($out);
    }

    /** Plain text for search snippets and previews. */
    public static function text(?string $html, int $limit = 0): string
    {
        $text = preg_replace('/<(br|\/p|\/li|\/h[2-4]|\/tr)\b[^>]*>/i', ' ', (string) $html) ?? '';
        $text = trim(preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_HTML5)) ?? '');

        return $limit > 0 && mb_strlen($text) > $limit ? rtrim(mb_substr($text, 0, $limit - 1)).'…' : $text;
    }

    /** Text typed into a legacy box as plain lines, whether or not the legacy CRM had put <br> at the line ends. */
    public static function typed(?string $text): string
    {
        return self::lines(preg_match('/<(br|p|div)\b/i', (string) $text) === 1 ? $text : nl2br((string) $text));
    }

    /**
     * Readable plain text that keeps paragraphs, line breaks and list bullets, for places that
     * only take text (ticket replies, emails). Links keep their address in brackets.
     */
    public static function lines(?string $html): string
    {
        $text = preg_replace('/[\r\n\t]+/', ' ', (string) $html) ?? '';
        $text = preg_replace('/<(script|style|head|title)\b.*?<\/\1\s*>/is', '', $text) ?? '';
        $text = preg_replace_callback('/<a\b[^>]*\bhref\s*=\s*(["\'])(.*?)\1[^>]*>(.*?)<\/a>/is', function (array $match): string {
            $label = trim(strip_tags($match[3]));
            $url = html_entity_decode($match[2], ENT_QUOTES | ENT_HTML5);

            return $label === '' || $label === $url || ! preg_match('/^(https?:|mailto:|tel:)/i', $url) ? ($label !== '' ? $label : $url) : "{$label} ({$url})";
        }, $text) ?? '';
        $text = preg_replace('/<br\b[^>]*>/i', "\n", $text) ?? '';
        $text = preg_replace('/<li\b[^>]*>/i', "\n• ", $text) ?? '';
        $text = preg_replace('/<\/(p|div|h[1-6]|blockquote|tr|ul|ol|table|pre)>/i', "\n\n", $text) ?? '';
        $text = preg_replace('/<\/t[dh]>/i', ' ', $text) ?? '';
        $text = str_replace("\u{00A0}", ' ', html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_HTML5));
        $lines = array_map(fn (string $line): string => trim(preg_replace('/[ \t]+/u', ' ', $line) ?? ''), explode("\n", $text));

        return trim(preg_replace("/\n{3,}/", "\n\n", implode("\n", $lines)) ?? '');
    }

    private static function cleanChildren(DOMNode $parent, bool $layout = false): void
    {
        foreach (iterator_to_array($parent->childNodes) as $node) {
            if ($node->nodeType === XML_TEXT_NODE) {
                continue;
            }
            if (! $node instanceof DOMElement) {
                $parent->removeChild($node); // comments, processing instructions, CDATA

                continue;
            }

            $tag = strtolower($node->tagName);
            if (in_array($tag, self::DROP, true)) {
                $parent->removeChild($node);

                continue;
            }
            if (isset(self::RENAME[$tag])) {
                $node = self::rename($node, self::RENAME[$tag]);
                $tag = $node->tagName;
            }
            $allowed = self::TAGS[$tag] ?? ($layout ? (self::DOCUMENT_TAGS[$tag] ?? null) : null);
            if ($layout && $tag === 'iframe') {
                $parent->removeChild($node);

                continue;
            }
            if ($allowed === null) {
                self::cleanChildren($node, $layout);
                self::unwrap($node);

                continue;
            }
            if ($layout) {
                $allowed = [...$allowed, ...self::DOCUMENT_ATTRIBUTES];
            }

            foreach (iterator_to_array($node->attributes) as $attribute) {
                if (! in_array(strtolower($attribute->name), $allowed, true)) {
                    $node->removeAttribute($attribute->name);
                }
            }
            if ($layout) {
                self::documentAttributes($node);
            }

            if (! self::keepElement($node, $tag, $layout)) {
                if ($tag === 'iframe' || $tag === 'img') {
                    $parent->removeChild($node);
                } else {
                    self::cleanChildren($node, $layout);
                    self::unwrap($node);
                }

                continue;
            }
            if ($tag === 'iframe') {
                // An embed carries nothing inside it.
                while ($node->firstChild) {
                    $node->removeChild($node->firstChild);
                }

                continue;
            }
            self::cleanChildren($node, $layout);
        }
    }

    /** Keeps only safe layout attributes and inline style declarations on a document element. */
    private static function documentAttributes(DOMElement $node): void
    {
        foreach (['align' => '/^(left|center|right|justify)$/i', 'valign' => '/^(top|middle|bottom|baseline)$/i',
            'width' => '/^\d{1,4}%?$/', 'height' => '/^\d{1,4}%?$/', 'border' => '/^\d{1,2}$/', 'cellpadding' => '/^\d{1,2}$/', 'cellspacing' => '/^\d{1,2}$/', 'span' => '/^\d{1,2}$/'] as $name => $pattern) {
            if ($node->hasAttribute($name) && ! preg_match($pattern, trim($node->getAttribute($name)))) {
                $node->removeAttribute($name);
            }
        }
        if (! $node->hasAttribute('style')) {
            return;
        }
        $kept = [];
        foreach (explode(';', html_entity_decode($node->getAttribute('style'), ENT_QUOTES | ENT_HTML5)) as $declaration) {
            [$property, $value] = array_pad(explode(':', $declaration, 2), 2, '');
            $property = strtolower(trim($property));
            $value = trim(preg_replace('/\s*!important\s*$/i', '', $value) ?? '');
            if ($value !== '' && strlen($value) <= 120 && in_array($property, self::DOCUMENT_STYLES, true) && preg_match(self::DOCUMENT_STYLE_VALUE, $value)
                && ! preg_match('/(position|fixed|absolute)/i', $value)) {
                $kept[] = $property.': '.$value;
            }
        }
        $kept === [] ? $node->removeAttribute('style') : $node->setAttribute('style', implode('; ', $kept));
    }

    /** Checks and normalizes the URL-bearing attributes. False means the element can't stay as it is. */
    private static function keepElement(DOMElement $node, string $tag, bool $layout = false): bool
    {
        foreach (['width', 'height', 'colspan', 'rowspan'] as $number) {
            if ($node->hasAttribute($number) && ! preg_match($layout ? '/^\d{1,4}%?$/' : '/^\d{1,4}$/', $node->getAttribute($number))) {
                $node->removeAttribute($number);
            }
        }

        if ($tag === 'a') {
            $href = trim($node->getAttribute('href'));
            if ($href === '' || ! self::safeLink($href)) {
                return false;
            }
            $node->setAttribute('href', $href);
            if (preg_match('#^https?://#i', $href)) {
                $node->setAttribute('rel', 'noopener noreferrer nofollow');
                $node->setAttribute('target', '_blank');
            }
        }
        if ($tag === 'img') {
            $src = trim($node->getAttribute('src'));
            // Remote images over https, or images the CRM serves itself (see ContentImage).
            $inline = $layout && preg_match('#^data:image/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+$#', $src);
            if (! preg_match('#^https://[^\s"<>]+$#i', $src) && ! preg_match('#^/content-images/[A-Za-z0-9]{40}$#', $src) && ! $inline) {
                return false;
            }
            $node->setAttribute('loading', 'lazy');
            $node->setAttribute('alt', $node->getAttribute('alt'));
        }
        if ($tag === 'iframe') {
            $src = trim($node->getAttribute('src'));
            $host = strtolower((string) parse_url($src, PHP_URL_HOST));
            if (! preg_match('#^https://#i', $src) || ! in_array($host, self::EMBED_HOSTS, true)) {
                return false;
            }
            $node->setAttribute('src', $src);
            $node->setAttribute('title', $node->getAttribute('title') ?: 'Embedded video');
            $node->setAttribute('loading', 'lazy');
            $node->setAttribute('allowfullscreen', '');
            $node->setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
            $node->setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-popups');
        }

        return true;
    }

    private static function safeLink(string $href): bool
    {
        if (str_contains($href, '\\') || preg_match('/[\x00-\x1F]/', $href)) {
            return false;
        }
        if (str_starts_with($href, '#') || (str_starts_with($href, '/') && ! str_starts_with($href, '//'))) {
            return true;
        }

        return (bool) preg_match('#^(https?://[^\s"<>]+|mailto:[^\s"<>]+|tel:[+0-9() .-]+)$#i', $href);
    }

    private static function rename(DOMElement $node, string $tag): DOMElement
    {
        $replacement = $node->ownerDocument->createElement($tag);
        while ($node->firstChild) {
            $replacement->appendChild($node->firstChild);
        }
        $node->parentNode->replaceChild($replacement, $node);

        return $replacement;
    }

    private static function unwrap(DOMElement $node): void
    {
        $parent = $node->parentNode;
        $block = in_array(strtolower($node->tagName), ['div', 'section', 'article', 'header', 'footer', 'figure', 'figcaption', 'center', 'main', 'aside', 'nav'], true);
        while ($node->firstChild) {
            $parent->insertBefore($node->firstChild, $node);
        }
        if ($block && $node->nextSibling !== null && $node->previousSibling !== null) {
            // Keep a line break where a block used to end inside running text.
            $parent->insertBefore($node->ownerDocument->createTextNode("\n"), $node);
        }
        $parent->removeChild($node);
    }
}
