<?php

namespace App\Tests\Entity;

use App\Entity\Project;
use App\Entity\ProjectPrefix;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ProjectPrefixTest extends TestCase
{
    /** @return iterable<string, array{string, string}> */
    public static function names(): iterable
    {
        yield 'first characters of two words' => ['Feed reader', 'FR'];
        yield 'first two of a single word' => ['Workboard', 'WO'];
        yield 'a hyphen ends a word' => ['Mobile-app', 'MA'];
        yield 'apostrophe U+0027' => ["Bob's App", 'BA'];
        yield 'apostrophe U+2018' => ["Bob\u{2018}s App", 'BA'];
        yield 'apostrophe U+2019' => ["Bob\u{2019}s App", 'BA'];
        yield 'apostrophe U+02BC, a letter in Unicode' => ["Bob\u{02BC}s App", 'BA'];
        yield 'apostrophe inside the only word' => ["O'Neil", 'ON'];
        yield 'an apostrophe alone' => ["'", 'P'];
        yield 'a digit' => ['7', '7'];
        yield 'precomposed accent' => ['Élan vital', 'ÉV'];
        yield 'decomposed accent, two words' => ["E\u{0301}lan vital", 'EV'];
        yield 'decomposed accent, one word' => ["E\u{0301}lan", 'EL'];
        yield 'another script' => ['日本語', '日本'];
        yield 'only an emoji' => ['🚀', 'P'];
        yield 'only symbols' => ['--- !?… ///', 'P'];
        yield 'sharp s never becomes two characters' => ['ßeta', 'ßE'];
        yield 'only the first two words count' => ['one two three', 'OT'];
    }

    #[DataProvider('names')]
    public function testPrefixComesFromTheName(string $name, string $prefix): void
    {
        self::assertSame($prefix, ProjectPrefix::for($name, []));
    }

    /** @return iterable<string, array{string, list<string>, string}> */
    public static function takenPrefixes(): iterable
    {
        yield 'taken once' => ['Fast rail', ['FR'], 'FR2'];
        yield 'FR and FR2 taken' => ['Free range', ['FR', 'FR2'], 'FR3'];
        yield 'the lowest free number' => ['Free range', ['FR', 'FR3'], 'FR2'];
        yield 'number free again without the base taken' => ['Free range', ['FR2'], 'FR'];
        yield 'F with a number meets a stored F2' => ['F', ['F', 'F2'], 'F3'];
        yield 'the name F2 meets F numbered 2' => ['F2', ['F', 'F2'], 'F22'];
        yield 'no letter or digit, P taken' => ['🚀', ['P'], 'P2'];
    }

    /** @param list<string> $taken */
    #[DataProvider('takenPrefixes')]
    public function testTakenPrefixGetsTheLowestFreeNumberFromTwo(string $name, array $taken, string $prefix): void
    {
        self::assertSame($prefix, ProjectPrefix::for($name, $taken));
    }

    public function testProjectKeepsItsPrefixWhenRenamed(): void
    {
        $project = new Project('Feed reader');
        $project->assignPrefix([]);

        $project->rename('News');

        self::assertSame('FR', $project->getPrefix());
    }
}
