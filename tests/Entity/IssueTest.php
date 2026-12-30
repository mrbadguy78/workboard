<?php

namespace App\Tests\Entity;

use App\Entity\BlankIssueTitle;
use App\Entity\Issue;
use App\Entity\Project;
use App\Entity\TooLongIssueTitle;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class IssueTest extends TestCase
{
    /** @return iterable<string, array{string, string}> */
    public static function acceptedTitles(): iterable
    {
        yield 'spaces and tab around' => ["  Fix login \t", 'Fix login'];
        yield 'Unicode whitespace around' => ["\u{00A0}\u{3000}Fix login\u{2003}", 'Fix login'];
        yield 'inner whitespace kept' => ['Fix  login', 'Fix  login'];
        yield '255 letters' => [str_repeat('a', 255), str_repeat('a', 255)];
        yield '255 letters with padding' => ['  '.str_repeat('a', 255).'  ', str_repeat('a', 255)];
        yield '255 two-byte characters' => [str_repeat("\u{00E9}", 255), str_repeat("\u{00E9}", 255)];
        yield '255 four-byte characters' => [str_repeat("\u{1F600}", 255), str_repeat("\u{1F600}", 255)];
        yield '253 letters and a combining pair' => [str_repeat('a', 253)."e\u{0301}", str_repeat('a', 253)."e\u{0301}"];
        yield 'markup kept verbatim' => ['<img src=x onerror=alert(1)>', '<img src=x onerror=alert(1)>'];
    }

    #[DataProvider('acceptedTitles')]
    public function testAcceptedTitleIsTrimmed(string $input, string $title): void
    {
        self::assertSame($title, (new Issue(new Project('Alpha'), $input))->getTitle());
    }

    /** @return iterable<string, array{string, class-string<\DomainException>}> */
    public static function rejectedTitles(): iterable
    {
        yield 'empty' => ['', BlankIssueTitle::class];
        yield 'spaces and tab' => [" \t ", BlankIssueTitle::class];
        yield 'Unicode whitespace only' => ["\u{00A0}\u{3000}", BlankIssueTitle::class];
        yield '256 letters' => [str_repeat('a', 256), TooLongIssueTitle::class];
        yield '255 letters and one two-byte character' => [str_repeat('a', 255)."\u{00E9}", TooLongIssueTitle::class];
        yield '256 four-byte characters' => [str_repeat("\u{1F600}", 256), TooLongIssueTitle::class];
        yield '254 letters and a combining pair' => [str_repeat('a', 254)."e\u{0301}", TooLongIssueTitle::class];
    }

    /** @param class-string<\DomainException> $exception */
    #[DataProvider('rejectedTitles')]
    public function testRejectedTitleCreatesNoIssue(string $input, string $exception): void
    {
        $this->expectException($exception);

        new Issue(new Project('Alpha'), $input);
    }
}
