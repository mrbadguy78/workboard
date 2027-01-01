<?php

namespace App\Tests;

use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

final class SmokeTest extends WebTestCase
{
    public function testHomePageServesTheApplicationRoot(): void
    {
        $client = static::createClient();
        $client->request('GET', '/');

        self::assertResponseIsSuccessful();
        self::assertSelectorExists('#root');
    }

    public function testHomePageLinksTheStylesheetAfterTheThemeScript(): void
    {
        $client = static::createClient();
        $client->request('GET', '/');

        $html = (string) $client->getResponse()->getContent();
        $head = substr($html, 0, (int) strpos($html, '</head>'));
        $script = strpos($head, '<script>');
        $stylesheet = strpos($head, '<link rel="stylesheet" href="/build/app.css">');

        self::assertSelectorExists('head link[rel=stylesheet][href="/build/app.css"]');
        self::assertNotFalse($script, 'the head has the inline theme script');
        self::assertNotFalse($stylesheet);
        self::assertLessThan($stylesheet, $script, 'the theme is set before the stylesheet loads');
        self::assertStringContainsString('data-theme', substr($head, $script, $stylesheet - $script));
    }
}
