<?php

namespace App\Tests\Entity;

use App\Entity\BlankIssueTitle;
use App\Entity\Issue;
use App\Entity\IssueType;
use App\Entity\Project;
use App\Entity\TooLongIssueDescription;
use App\Entity\TooLongIssueTitle;
use App\Entity\UnknownIssueType;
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

    /** @return iterable<string, array{?string, ?string}> entered and stored */
    public static function descriptions(): iterable
    {
        yield 'none entered' => [null, null];
        yield 'whitespace kept as entered' => ["  - a\n\n\tb  \n", "  - a\n\n\tb  \n"];
        yield 'line endings unified' => ["a\r\nb\rc", "a\nb\nc"];
        yield 'a lone CR before CR LF' => ["a\r\r\nb", "a\n\nb"];
        yield 'empty' => ['', null];
        yield 'only whitespace' => [" \t\r\n ", null];
        yield 'only Unicode whitespace' => ["\u{00A0}\u{3000}\u{2003}", null];
        yield 'only whitespace, longer than the limit' => [str_repeat(' ', 10001), null];
        yield '10,000 characters' => [str_repeat('a', 10000), str_repeat('a', 10000)];
        yield '10,000 four-byte characters' => [str_repeat("\u{1F600}", 10000), str_repeat("\u{1F600}", 10000)];
        yield '10,000 characters once CR LF is one' => [str_repeat("a\r\n", 5000), str_repeat("a\n", 5000)];
        yield 'a long run of spaces inside' => ['a'.str_repeat(' ', 9998).'b', 'a'.str_repeat(' ', 9998).'b'];
        yield 'markup kept verbatim' => ['<img src=x onerror=alert(1)>', '<img src=x onerror=alert(1)>'];
    }

    #[DataProvider('descriptions')]
    public function testDescriptionIsStoredAsEnteredWithUnifiedLineEndings(?string $entered, ?string $stored): void
    {
        $issue = new Issue(new Project('Alpha'), 'Title', 'task', $entered);

        self::assertSame($stored, $issue->getDescription());
    }

    public function testDescriptionOfMoreThan10000CharactersIsRejected(): void
    {
        $this->expectException(TooLongIssueDescription::class);

        new Issue(new Project('Alpha'), 'Title', 'task', str_repeat('a', 10001));
    }

    public function testDescriptionThatIsNotUtf8IsRejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);

        new Issue(new Project('Alpha'), 'Title', 'task', "\xC3\x28");
    }

    public function testNewIssueIsATaskWithoutADescription(): void
    {
        $issue = new Issue(new Project('Alpha'), 'Title');

        self::assertSame(IssueType::Task, $issue->getType());
        self::assertNull($issue->getDescription());
    }

    public function testTheTypesAreExactlyEpicStoryTaskAndBug(): void
    {
        self::assertSame(['epic', 'story', 'task', 'bug'], array_column(IssueType::cases(), 'value'));
        foreach (IssueType::cases() as $type) {
            self::assertSame($type, (new Issue(new Project('Alpha'), 'Title', $type->value))->getType());
        }
    }

    /** @return iterable<string, array{string}> */
    public static function unknownTypes(): iterable
    {
        yield 'another word' => ['feature'];
        yield 'capital letter' => ['Task'];
        yield 'padded' => [' task'];
        yield 'empty' => [''];
    }

    #[DataProvider('unknownTypes')]
    public function testUnknownTypeIsRejected(string $type): void
    {
        $this->expectException(UnknownIssueType::class);

        new Issue(new Project('Alpha'), 'Title', $type);
    }

    public function testEditChangesOnlyTheValuesItIsGiven(): void
    {
        $issue = new Issue(new Project('Alpha'), 'Title', 'story', 'Text');

        $issue->edit(title: '  New title ');
        self::assertSame(['New title', IssueType::Story, 'Text'], [$issue->getTitle(), $issue->getType(), $issue->getDescription()]);

        $issue->edit(type: 'bug');
        self::assertSame(['New title', IssueType::Bug, 'Text'], [$issue->getTitle(), $issue->getType(), $issue->getDescription()]);

        $issue->edit(description: "a\r\nb");
        self::assertSame(['New title', IssueType::Bug, "a\nb"], [$issue->getTitle(), $issue->getType(), $issue->getDescription()]);

        $issue->edit(description: '');
        self::assertSame(['New title', IssueType::Bug, null], [$issue->getTitle(), $issue->getType(), $issue->getDescription()]);
    }

    /** @return iterable<string, array{?string, ?string, ?string, class-string<\DomainException>}> */
    public static function severalWrongValues(): iterable
    {
        yield 'title before type and description' => [' ', 'feature', str_repeat('a', 10001), BlankIssueTitle::class];
        yield 'type before description' => ['New title', 'feature', str_repeat('a', 10001), UnknownIssueType::class];
        yield 'description after a good title and type' => ['New title', 'bug', str_repeat('a', 10001), TooLongIssueDescription::class];
    }

    /** @param class-string<\DomainException> $exception */
    #[DataProvider('severalWrongValues')]
    public function testRejectedEditReportsTheFirstWrongValueAndChangesNothing(?string $title, ?string $type, ?string $description, string $exception): void
    {
        $issue = new Issue(new Project('Alpha'), 'Title', 'story', 'Text');

        try {
            $issue->edit($title, $type, $description);
            self::fail('A wrong value was accepted.');
        } catch (\DomainException $refused) {
            self::assertInstanceOf($exception, $refused);
        }

        self::assertSame(['Title', IssueType::Story, 'Text'], [$issue->getTitle(), $issue->getType(), $issue->getDescription()]);
    }
}
