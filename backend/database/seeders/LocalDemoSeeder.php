<?php

namespace Database\Seeders;

use App\Enums\LeadSource;
use App\Enums\LeadStatus;
use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Expense;
use App\Models\Lead;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use LogicException;

class LocalDemoSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->isLocal() || ! config('app.demo_data')) {
            throw new LogicException('Demo data requires a local environment and CRM_DEMO_DATA=true.');
        }

        DB::transaction(function (): void {
            $customerAccount = CustomerAccount::firstOrCreate(['name' => 'Morgan Household (Demo)']);
            $anotherAccount = CustomerAccount::firstOrCreate(['name' => 'Parker Household (Demo)']);

            $admin = $this->demoUser('admin@smartchoice.test', 'Avery Bennett', UserRole::Admin);
            $staff = $this->demoUser('staff@smartchoice.test', 'Jordan Ellis', UserRole::Staff);
            $coordinator = $this->demoUser('coordination@smartchoice.test', 'Casey Nguyen', UserRole::Staff);
            $this->demoUser('customer@smartchoice.test', 'Jamie Morgan', UserRole::Customer, $customerAccount->id);

            $examples = [
                ['Taylor Kitchen Remodel', LeadStatus::Won, LeadSource::Referral, [$staff->id, $admin->id]],
                ['Bayview Addition', LeadStatus::Contacted, LeadSource::Phone, [$coordinator->id]],
                ['Westshore Exterior Repairs', LeadStatus::Qualified, LeadSource::Website, [$admin->id, $coordinator->id]],
                ['Riverbend Deck Replacement', LeadStatus::New, LeadSource::Referral, [$staff->id]],
                ['Lakeside Bathroom Renovation', LeadStatus::Qualified, LeadSource::Website, [$staff->id, $coordinator->id]],
                ['Pinecrest Screen Enclosure', LeadStatus::Contacted, LeadSource::Phone, [$coordinator->id]],
                ['Oak Grove Patio Extension', LeadStatus::New, LeadSource::Website, [$staff->id]],
            ];

            foreach ($examples as $index => [$name, $status, $source, $assignees]) {
                $lead = Lead::firstOrNew(['name' => $name, 'created_by' => $admin->id]);

                if (! $lead->exists) {
                    $lead->fill([
                        'status' => $status,
                        'source' => $source,
                        'email' => 'lead'.($index + 1).'@example.test',
                        'phone' => sprintf('(813) 555-01%02d', $index),
                    ]);
                    $lead->save();
                    $lead->assignees()->attach($assignees);
                }
            }

            $project = Project::firstOrCreate([
                'customer_account_id' => $customerAccount->id,
                'name' => 'Morgan Kitchen Renovation',
            ], [
                'status' => 'in_progress',
                'summary' => 'Cabinet installation is underway. Your project coordinator will confirm the countertop measurement date.',
            ]);
            Project::firstOrCreate([
                'customer_account_id' => $customerAccount->id,
                'name' => 'Covered Patio Planning',
            ], [
                'status' => 'planning',
                'summary' => 'Your design consultation is complete. We are preparing the layout options for your review.',
            ]);
            $project->members()->syncWithoutDetaching([$staff->id, $coordinator->id]);
            foreach ([
                ['Cabinet installation', 'in_progress', true, $staff->id],
                ['Confirm vendor quote', 'not_started', false, $coordinator->id],
            ] as [$name, $status, $visible, $assignee]) {
                if (! $project->tasks()->withTrashed()->where('name', $name)->exists()) {
                    $project->tasks()->create([
                        'name' => $name,
                        'status' => $status,
                        'client_visible' => $visible,
                    ])->assignees()->attach($assignee);
                }
            }

            Project::firstOrCreate([
                'customer_account_id' => $anotherAccount->id,
                'name' => 'Parker Exterior Refresh',
            ], [
                'status' => 'completed',
                'summary' => 'The final exterior walkthrough is complete.',
            ]);

            $this->seedFinance($admin, [$customerAccount, $anotherAccount]);
        });
    }

    /** @param  list<CustomerAccount>  $accounts */
    private function seedFinance(User $admin, array $accounts): void
    {
        if (Expense::withTrashed()->exists()) {
            return;
        }
        $today = CarbonImmutable::today();
        $plans = [
            [0, 'Kitchen cabinets and install', 9, 1840000, 1840000],
            [1, 'Exterior paint, phase 1', 8, 620000, 620000],
            [0, 'Bathroom remodel deposit', 6, 1250000, 1250000],
            [1, 'Exterior paint, phase 2', 4, 540000, 300000],
            [0, 'Deck framing and boards', 2, 980000, 400000],
            [1, 'Gutter replacement', 1, 265000, 0],
            [0, 'Monthly maintenance plan', 0, 45000, 0],
        ];
        foreach ($plans as [$account, $title, $monthsAgo, $cents, $paid]) {
            $issued = min($today, $today->subMonthsNoOverflow($monthsAgo)->startOfMonth()->addDays(4));
            $invoice = new SalesDocument;
            $invoice->forceFill([
                'customer_account_id' => $accounts[$account]->id, 'created_by' => $admin->id, 'kind' => 'invoice', 'status' => 'published',
                'title' => $title, 'items' => [['description' => $title, 'quantity' => 1, 'unit_cents' => $cents]],
                'subtotal_cents' => $cents, 'total_cents' => $cents, 'paid_cents' => $paid, 'issue_date' => $issued, 'due_date' => $issued->addDays(30),
                'published_at' => $issued, 'revision' => 2,
                'recurrence' => $monthsAgo === 0 ? 'monthly' : null, 'next_recurs_on' => $monthsAgo === 0 ? $issued->addMonthNoOverflow() : null,
            ])->save();
            if ($paid > 0) {
                (new SalesPayment)->forceFill([
                    'sales_document_id' => $invoice->id, 'amount_cents' => $paid, 'paid_on' => $issued->addDays(12),
                    'method' => $account === 0 ? 'bank_transfer' : 'check', 'reference' => $account === 0 ? null : 'CHK '.(1000 + $monthsAgo), 'recorded_by' => $admin->id,
                ])->save();
            }
        }
        $expenses = [
            ['materials', 'Cabinet order', 'Cabinet Supply Co.', 9, 760000],
            ['subcontractor', 'Electrical rough-in', 'Bright Line Electric', 8, 210000],
            ['materials', 'Exterior paint and primer', 'Sherwin-Williams', 7, 148000],
            ['equipment', 'Scaffold rental', 'United Rentals', 5, 64000],
            ['permits', 'Bathroom permit', 'City permit office', 6, 32500],
            ['vehicle', 'Truck fuel', 'Shell', 3, 41200],
            ['materials', 'Composite deck boards', 'Home Depot', 2, 388000],
            ['software', 'Design software', 'SketchUp', 1, 34900],
            ['marketing', 'Yard signs', 'Vistaprint', 0, 18900],
        ];
        foreach ($expenses as [$category, $title, $vendor, $monthsAgo, $cents]) {
            (new Expense)->forceFill([
                'category' => $category, 'title' => $title, 'vendor' => $vendor, 'amount_cents' => $cents,
                'spent_on' => min($today, $today->subMonthsNoOverflow($monthsAgo)->startOfMonth()->addDays(9)), 'billable' => $category === 'materials',
                'customer_account_id' => in_array($category, ['materials', 'subcontractor', 'permits'], true) ? $accounts[0]->id : null,
                'recorded_by' => $admin->id,
            ])->save();
        }
    }

    private function demoUser(string $email, string $name, UserRole $role, ?int $accountId = null): User
    {
        $user = User::query()->where('email', $email)->first();

        if ($user) {
            return $user;
        }

        $user = new User([
            'email' => $email,
            'name' => $name,
            'password' => 'SmartChoice-demo-2026!',
        ]);
        $user->role = $role;
        $user->customer_account_id = $accountId;
        $user->save();

        return $user;
    }
}
