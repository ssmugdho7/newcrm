<?php

namespace Database\Seeders;

use App\Enums\LeadSource;
use App\Enums\LeadStatus;
use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\Project;
use App\Models\User;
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
        });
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
