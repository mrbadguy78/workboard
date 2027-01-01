<?php

namespace App\Entity;

/**
 * The one whitespace rule: what is trimmed from project names and issue titles,
 * and what makes a description blank.
 */
final class SurroundingWhitespace
{
    /**
     * True when the valid UTF-8 text holds nothing but whitespace. Unlike
     * {@see self::trim()} this reads the text once, however long a run of
     * spaces inside it is.
     */
    public static function isBlank(string $text): bool
    {
        return 1 === preg_match('/^[\s\p{Z}]*\z/u', $text);
    }

    /**
     * Removes leading and trailing Unicode whitespace; inner whitespace is
     * kept. Null when the text is not valid UTF-8.
     */
    public static function trim(string $text): ?string
    {
        return preg_replace('/^[\s\p{Z}]+|[\s\p{Z}]+$/u', '', $text);
    }
}
