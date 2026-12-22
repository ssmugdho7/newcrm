<?php

namespace App\Support;

/**
 * Feature grants an administrator can give to individual staff members.
 * Administrators hold all of them. Workspace settings (staff, trash, appearance,
 * add-ons and hosting) stay administrator-only and are not grantable.
 */
final class Permissions
{
    public const LEADS_VIEW_ALL = 'leads.view_all';

    public const LEADS_DELETE = 'leads.delete';

    public const CUSTOMERS_MANAGE = 'customers.manage';

    public const PROJECTS_MANAGE = 'projects.manage';

    public const SUPPORT_MANAGE = 'support.manage';

    public const FILES_MANAGE = 'files.manage';

    public const SALES_MANAGE = 'sales.manage';

    public const SALES_VIEW = 'sales.view';

    public const APPOINTMENTS_MANAGE = 'appointments.manage';

    public const PURCHASING_MANAGE = 'purchasing.manage';

    public const PURCHASING_VIEW = 'purchasing.view';

    public const KNOWLEDGE_BASE_VIEW = 'knowledge_base.view';

    public const KNOWLEDGE_BASE_MANAGE = 'knowledge_base.manage';

    public const ACCOUNTING_VIEW = 'accounting.view';

    public const ACCOUNTING_MANAGE = 'accounting.manage';

    /** A view grant is implied by the matching manage grant. */
    public const IMPLIED_BY = [self::SALES_VIEW => self::SALES_MANAGE, self::PURCHASING_VIEW => self::PURCHASING_MANAGE, self::KNOWLEDGE_BASE_VIEW => self::KNOWLEDGE_BASE_MANAGE, self::ACCOUNTING_VIEW => self::ACCOUNTING_MANAGE];

    public const HR_MANAGE = 'hr.manage';

    public const TRAINING_MANAGE = 'training.manage';

    public const TIME_OFF_APPROVE = 'time_off.approve';

    public const PHONE_USE = 'phone.use';

    /** Solar analyses, proposals, the Solar settings and equipment lists. */
    public const SOLAR_MANAGE = 'solar.manage';

    /** @return array<string, array{label: string, description: string}> */
    public static function catalog(): array
    {
        return [
            self::LEADS_VIEW_ALL => ['label' => 'See every lead', 'description' => 'View and update all leads, not only the ones they created or are assigned to.'],
            self::LEADS_DELETE => ['label' => 'Delete leads', 'description' => 'Move leads to Trash.'],
            self::CUSTOMERS_MANAGE => ['label' => 'Manage customers', 'description' => 'Create and edit customer accounts and contacts, and convert leads.'],
            self::PROJECTS_MANAGE => ['label' => 'Manage projects', 'description' => 'See every project, and create, edit or delete projects, milestones and tasks.'],
            self::SUPPORT_MANAGE => ['label' => 'Manage support', 'description' => 'See every ticket, reassign tickets and delete them.'],
            self::FILES_MANAGE => ['label' => 'Manage customer files', 'description' => 'Upload, share and remove files for any customer account.'],
            self::SALES_VIEW => ['label' => 'See sales and finance', 'description' => 'Read-only: estimates, invoices, contracts, expenses, their files and PDFs, and finance reports. No changes.'],
            self::SALES_MANAGE => ['label' => 'Manage sales and finance', 'description' => 'Estimates, invoices, payments, expenses and finance reports. Includes seeing them.'],
            self::ACCOUNTING_VIEW => ['label' => 'See the accounting books', 'description' => 'Read-only: chart of accounts, journal and accounting reports such as profit and loss and the balance sheet.'],
            self::ACCOUNTING_MANAGE => ['label' => 'Keep the accounting books', 'description' => 'Add and change accounts, journal entries and transfers, sort bank transactions, and choose how invoices, payments and expenses post. Includes seeing them.'],
            self::PURCHASING_VIEW => ['label' => 'See purchasing', 'description' => 'Read-only: subcontractors, suppliers, their documents and purchase orders. No changes.'],
            self::PURCHASING_MANAGE => ['label' => 'Manage purchasing', 'description' => 'Subcontractors, suppliers and purchase orders, and turning received orders into expenses. Includes seeing them.'],
            self::KNOWLEDGE_BASE_VIEW => ['label' => 'Read the knowledge base', 'description' => 'Read every article in the staff knowledge base, including staff-only ones. Customer articles are public anyway.'],
            self::KNOWLEDGE_BASE_MANAGE => ['label' => 'Manage the knowledge base', 'description' => 'Write, edit, hide and delete articles and their groups. Includes reading them.'],
            self::TRAINING_MANAGE => ['label' => 'Manage training manuals', 'description' => 'See every training book and draft, write and change books and articles, choose who reads each book, and delete them.'],
            self::HR_MANAGE => ['label' => 'Manage team and payroll', 'description' => 'Employment and pay details, payroll hours and the private tax and bank details of every staff member.'],
            self::TIME_OFF_APPROVE => ['label' => 'Approve time off', 'description' => 'See every time off request and approve or decline other people\'s requests.'],
            self::PHONE_USE => ['label' => 'Call and text customers', 'description' => 'Place calls and send texts through the business number, read every text conversation and the call list, and play call recordings.'],
            self::SOLAR_MANAGE => ['label' => 'Solar', 'description' => 'Make solar analyses, send solar proposals and turn them into contracts, and change the Solar settings, equipment and utilities.'],
            self::APPOINTMENTS_MANAGE => ['label' => 'Manage every appointment', 'description' => 'See and change everyone\'s appointments, not only the ones they booked or attend.'],
        ];
    }

    /** @return list<string> */
    public static function keys(): array
    {
        return array_keys(self::catalog());
    }
}
