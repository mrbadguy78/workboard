<?php

namespace App\Entity;

/**
 * The one prefix rule, used by new projects and by the migration that gave the
 * older ones theirs.
 */
final class ProjectPrefix
{
    /** U+02BC is a letter in Unicode, so it would otherwise be part of a word. */
    private const APOSTROPHES = ["'", "\u{2018}", "\u{2019}", "\u{02BC}"];

    /**
     * The first characters of the first two words, or the first two of a single
     * word, or P without any letter or digit; in capitals. When taken, the
     * lowest free number from 2 is added.
     *
     * @param list<string> $taken every prefix in use
     */
    public static function for(string $name, array $taken): string
    {
        preg_match_all('/[\p{L}\p{Nd}][\p{L}\p{M}\p{Nd}]*/u', str_replace(self::APOSTROPHES, '', $name), $matches);
        // Combining marks belong to a word but are not counted.
        $words = preg_replace('/\p{M}+/u', '', $matches[0]);

        $base = match (\count($words)) {
            0 => 'P',
            1 => mb_substr($words[0], 0, 2, 'UTF-8'),
            default => mb_substr($words[0], 0, 1, 'UTF-8').mb_substr($words[1], 0, 1, 'UTF-8'),
        };
        // The simple mapping never turns one character into two (ß stays ß).
        $base = mb_convert_case($base, MB_CASE_UPPER_SIMPLE, 'UTF-8');

        $prefix = $base;
        for ($number = 2; \in_array($prefix, $taken, true); ++$number) {
            $prefix = $base.$number;
        }

        return $prefix;
    }
}
