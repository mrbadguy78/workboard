<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use App\Entity\ProjectPrefix;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * One transaction: when any statement fails, nothing changes. No existing value
 * is changed. App\Entity\ProjectPrefix must stay while this migration exists.
 */
final class Version20270101000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Give projects a prefix and an issue counter, and issues a number, a type and a description';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE project ADD prefix VARCHAR(16) DEFAULT NULL, ADD last_issue_number INT DEFAULT 0 NOT NULL');

        // Read now, written after the column exists. In PHP, because upper()
        // and character classes in SQL depend on the database locale. A project
        // added in between keeps no prefix, so SET NOT NULL below fails.
        $taken = [];
        foreach ($this->connection->fetchAllAssociative('SELECT id, name FROM project ORDER BY id') as $project) {
            $prefix = ProjectPrefix::for($project['name'], $taken);
            $taken[] = $prefix;
            $this->addSql('UPDATE project SET prefix = :prefix WHERE id = :id', ['prefix' => $prefix, 'id' => $project['id']]);
        }

        $this->addSql("ALTER TABLE issue ADD number INT DEFAULT NULL, ADD type VARCHAR(16) DEFAULT 'task' NOT NULL, ADD description TEXT DEFAULT NULL");
        // Oldest first, so newest first by number is the order by id of before.
        $this->addSql('UPDATE issue SET number = numbered.number FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY project_id ORDER BY id) AS number FROM issue) AS numbered WHERE issue.id = numbered.id');
        $this->addSql('UPDATE project SET last_issue_number = (SELECT COUNT(*) FROM issue WHERE issue.project_id = project.id)');

        $this->addSql('ALTER TABLE project ALTER prefix SET NOT NULL');
        $this->addSql('ALTER TABLE issue ALTER number SET NOT NULL, ALTER type DROP DEFAULT');
        $this->addSql('CREATE UNIQUE INDEX uniq_project_prefix ON project (prefix)');
        // The unique index below starts with project_id and replaces this one.
        $this->addSql('DROP INDEX IDX_12AD233E166D1F9C');
        $this->addSql('CREATE UNIQUE INDEX uniq_issue_project_number ON issue (project_id, number)');
    }

    /** Keeps projects and issues; prefixes, numbers, types and descriptions are lost. */
    public function down(Schema $schema): void
    {
        $this->addSql('CREATE INDEX IDX_12AD233E166D1F9C ON issue (project_id)');
        $this->addSql('DROP INDEX uniq_issue_project_number');
        $this->addSql('DROP INDEX uniq_project_prefix');
        $this->addSql('ALTER TABLE issue DROP number, DROP type, DROP description');
        $this->addSql('ALTER TABLE project DROP prefix, DROP last_issue_number');
    }
}
