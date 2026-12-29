<?php

namespace App\Tests\Entity;

use App\Entity\BlankProjectName;
use App\Entity\Project;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ProjectTest extends TestCase
{
    /** @return iterable<string, array{string, string}> */
    public static function trimmedNames(): iterable
    {
        yield 'spaces around' => ['  Alpha  ', 'Alpha'];
        yield 'tab and newline around' => ["\tAlpha\n", 'Alpha'];
        yield 'inner space kept' => ['Alpha Beta', 'Alpha Beta'];
        yield 'inner double space kept' => [' Alpha  Beta ', 'Alpha  Beta'];
        yield 'no-break space and ideographic space around' => ["\u{00A0}Alpha\u{3000}", 'Alpha'];
        yield 'inner tab kept' => ["Alpha\tBeta", "Alpha\tBeta"];
    }

    #[DataProvider('trimmedNames')]
    public function testNameIsTrimmedAtBothEnds(string $input, string $stored): void
    {
        self::assertSame($stored, (new Project($input))->getName());
    }

    /** @return iterable<string, array{string}> */
    public static function blankNames(): iterable
    {
        yield 'empty' => [''];
        yield 'spaces' => ['   '];
        yield 'tab and newline' => ["\t\n"];
        yield 'no-break space' => ["\u{00A0}"];
        yield 'ideographic space' => ["\u{3000}"];
    }

    #[DataProvider('blankNames')]
    public function testBlankNameIsRejected(string $input): void
    {
        $this->expectException(BlankProjectName::class);

        new Project($input);
    }

    public function testNamesDifferingOnlyInCaseOrOuterSpaceShareTheKey(): void
    {
        $key = (new Project('Alpha'))->getNameKey();

        self::assertSame($key, (new Project('alpha'))->getNameKey());
        self::assertSame($key, (new Project(' ALPHA '))->getNameKey());
    }

    public function testDifferentNamesHaveDifferentKeys(): void
    {
        $key = (new Project('Alpha'))->getNameKey();

        self::assertNotSame($key, (new Project('Alpha2'))->getNameKey());
        self::assertNotSame($key, (new Project('Alph'))->getNameKey());
    }

    public function testNonEnglishLettersFoldToTheSameKey(): void
    {
        self::assertSame(
            (new Project('Ärger'))->getNameKey(),
            (new Project('ärger'))->getNameKey(),
        );
        self::assertSame(
            (new Project('Straße'))->getNameKey(),
            (new Project('STRASSE'))->getNameKey(),
        );
    }

    public function testKeyIsTheSha256HexOfTheFoldedName(): void
    {
        self::assertSame(
            hash('sha256', 'alpha'),
            (new Project('Alpha'))->getNameKey(),
        );
    }

    public function testMarkupIsKeptVerbatim(): void
    {
        $markup = '<script>alert(1)</script>';

        self::assertSame($markup, (new Project($markup))->getName());
    }

    public function testNewProjectHasNoIdUntilStored(): void
    {
        self::assertNull((new Project('Alpha'))->getId());
    }

    #[DataProvider('trimmedNames')]
    public function testRenameTrimsAtBothEndsLikeTheConstructor(string $input, string $stored): void
    {
        $project = new Project('Before');

        $project->rename($input);

        self::assertSame($stored, $project->getName());
        self::assertSame((new Project($stored))->getNameKey(), $project->getNameKey());
    }

    public function testCaseOnlyRenameKeepsTheKey(): void
    {
        $project = new Project('Alpha');
        $key = $project->getNameKey();

        $project->rename('ALPHA');

        self::assertSame('ALPHA', $project->getName());
        self::assertSame($key, $project->getNameKey());
    }

    public function testRenameToADifferentNameChangesTheKeyAndFreesTheOldOne(): void
    {
        $project = new Project('Alpha');

        $project->rename('Gamma');

        self::assertSame((new Project('gamma'))->getNameKey(), $project->getNameKey());
        self::assertNotSame((new Project('Alpha'))->getNameKey(), $project->getNameKey());
    }

    #[DataProvider('blankNames')]
    public function testBlankRenameIsRejectedAndChangesNothing(string $input): void
    {
        $project = new Project('Alpha');
        $key = $project->getNameKey();

        try {
            $project->rename($input);
            self::fail('A blank name was accepted.');
        } catch (BlankProjectName) {
        }

        self::assertSame('Alpha', $project->getName());
        self::assertSame($key, $project->getNameKey());
    }

    public function testRenameToInvalidUtf8IsRejectedAndChangesNothing(): void
    {
        $project = new Project('Alpha');

        try {
            $project->rename("\xC3\x28");
            self::fail('Invalid UTF-8 was accepted.');
        } catch (\InvalidArgumentException) {
        }

        self::assertSame('Alpha', $project->getName());
    }

    public function testRenameKeepsMarkupVerbatim(): void
    {
        $markup = '<img src=x onerror=alert(1)>';
        $project = new Project('Alpha');

        $project->rename($markup);

        self::assertSame($markup, $project->getName());
    }
}
