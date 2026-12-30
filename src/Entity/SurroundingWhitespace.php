<?php

namespace App\Entity;

/** The one trim rule for project names and issue titles. */
final class SurroundingWhitespace
{
    /**
     * Removes leading and trailing Unicode whitespace; inner whitespace is
     * kept. Null when the text is not valid UTF-8.
     */
    public static function trim(string $text): ?string
    {
        return preg_replace('/^[\s\p{Z}]+|[\s\p{Z}]+$/u', '', $text);
    }
}
