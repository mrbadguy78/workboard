<?php

namespace App\Entity;

/** Classifies an issue, nothing more. */
enum IssueType: string
{
    case Epic = 'epic';
    case Story = 'story';
    case Task = 'task';
    case Bug = 'bug';
}
