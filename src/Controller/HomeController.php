<?php

namespace App\Controller;

use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class HomeController extends AbstractController
{
    #[Route('/', name: 'home', methods: ['GET'])]
    // The same React shell: the page reads the address. No requirement on {id},
    // so that a bad identifier gets the page's missing state.
    #[Route('/projects/{id}', name: 'project_page', methods: ['GET'])]
    public function __invoke(): Response
    {
        return $this->render('home.html.twig');
    }
}
