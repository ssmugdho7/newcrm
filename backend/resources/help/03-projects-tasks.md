# Projects and tasks

## Create a project
Page: /admin/projects/new
Needs: projects.manage
Also: new job project start team
1. Open **Projects** and press **New project**.
2. Choose the customer account, type the name, choose the status, dates and **Billing type**, type the price and the summary, and tick the project team.
3. Tick **Show project and summary in customer portal** if the customer should follow it.
4. Save.

The customer must exist first. A project keeps its customer after it is created. Staff see only the projects they are on, unless they can manage projects.

## Find projects, or change many at once
Page: /admin/projects
Also: project list search filter overdue columns export csv excel gantt chart calendar of all jobs status counts
Open **Projects**. The cards on top count the active, overdue and permitted jobs and their value. Press a card or a status under them to see only those. **Filters** has team member, billing type, dates and tag.

- Press a column's name to sort by it. **Columns** hides columns or adds price, hours and your own fields. The CRM remembers both.
- Tick projects and press **Change selected** to move them to another status, export or delete them.
- **Export** saves the list as a file for Excel.
- **Show as a timeline** draws every project as a bar from its start date to its deadline.

## See everything about a project
Page: /admin/projects
Also: project page tabs money invoiced paid expenses margin hours left progress invoices estimates contracts of a job
Open a project. The top shows its contract value and what was invoiced, paid and spent. The list at the side (a row you can swipe on a phone) has its tasks, timesheets, permits, change orders, files, invoices, estimates, contracts, expenses, notes and the rest. **Overview** shows the progress, the days left, the hours and the money in detail. Money shows only if your account may see sales.

## Edit a project or change its team or status
Page: /admin/projects
Needs: projects.manage
Also: complete finish project update members delete pin
Open the project and press **Edit project** at the top. To change only the status, press **Mark as**. If you finish a project that still has open tasks, the CRM offers to complete them too. **More** has **Pin project**, which marks it for you, and, for administrators, **View project as customer**.

The progress follows the finished tasks, or untick **Work out the progress from the finished tasks** on the edit page and set it yourself. A project marked **Permit needed** can't be completed until each permit's stage is Final inspection passed. **Delete project** moves it and its tasks to Trash.

## Change a project's dates or note a delay
Page: /admin/projects
Needs: projects.manage
Also: timeline deadline move postpone late rain delay reason schedule gantt
1. Open the project, press **More** and then **Adjust timeline**.
2. Change the start date or the deadline and type the reason. To only note a delay, leave the dates as they are.
3. Press **Save**. The change and the reason stay in the project's activity.

**Timeline** in the list at the side draws the tasks as bars, grouped by milestone, person or status.

## Copy a project
Page: /admin/projects
Needs: projects.manage
Also: duplicate project template same job again reuse tasks
1. Open the project, press **More** and then **Copy project**.
2. Type the new name, choose the customer and the start date, and tick what to bring along: team, milestones, tasks and their checklists, people and followers.
3. Press **Copy project**. The dates keep their distance from the start date, and the tasks start as not started.

## Invoice a project
Page: /admin/projects
Needs: sales.manage
Also: bill project hours expenses price time progress invoice
1. Open the project and press **Invoice project**.
2. Choose an amount of the price, or the logged hours in one line, a line per task or a line per timesheet. Tick the billable expenses to add.
3. Press **Create draft invoice**, check the lines and send it like any other invoice.

Hours and expenses on an invoice aren't offered again. If you delete the draft, they come back.

## Change the project statuses
Page: /admin/project-statuses
Needs: admin
Also: rename add project stage step color order workflow
Open **Settings > Project statuses**. Add, rename, recolour or reorder the steps. **Stands for** says whether its projects count as planned, in progress, completed or cancelled. A status that any project uses can't be removed.

## Create a task on a project
Page: /admin/projects
Needs: projects.manage
Also: assign task due date repeat recurring checklist priority milestone rate billable
1. Open the project, choose **Tasks** in the list at the side and press **New task**.
2. Type the name and description, choose the priority, dates and milestone, and tick everyone who does it. They must be on the project team.
3. To repeat it, fill in **Every** and the unit. A fresh copy is made each cycle.
4. Save. The people assigned get a notice.

## Add a to-do that isn't on a project
Page: /admin/tasks/new
Also: standalone task personal assign someone new to-do
1. Open **Tasks** and press **New to-do**.
2. Type what needs doing, the due date and who does it. You can link it to a customer or a lead.
3. Save.

For a private list that nobody else sees, use **My work > My to-dos**.

## Find a task
Page: /admin/tasks
Also: search task overdue due this week my tasks filter
Open **Tasks**. Type part of the task or project name, choose a status or a due date (Overdue, Due in the next 7 days), or tick **Only my tasks**, then press **Apply filter**.

## Update a task: status, checklist, comments
Page: /admin/tasks
Also: finish complete task comment follow discussion
Open **Tasks** and open the task. Choose the status and press **Update status**, tick or add checklist items, or write under **Discussion**. **Follow** tells you about comments and status changes on a task that isn't yours.

## Track your time
Page: /admin/time
Also: timer timesheet hours log time clock in start stop
1. Open a task and press **Start timer**. The running timer shows at the top of every page.
2. Press stop when you finish.

To add time afterwards, open the task and use **+ Log time manually**. **My work > Timesheet** shows your week. Starting another timer stops the first one.

## Add milestones to a project
Page: /admin/projects
Needs: projects.manage
Also: milestone target date progress
Open the project, choose **Milestones** in the list at the side, type the name, dates and status, tick **Show in customer portal** if the customer should see it, and press **Add milestone**.

## Turn a scope of work into tasks
Page: /admin/projects
Needs: projects.manage
Also: schedule day 1 execution plan scope convert
1. Press **Edit project**. Set the start date and write the **Scope of work** with lines such as "Day 1: Demolition" and the details underneath.
2. Save, then find **Execution schedule** on the project and press the button that creates tasks from the scope.

One staff-only task is made for each day that has none. Customers never see the scope.

## Record permits and inspections
Page: /admin/projects
Needs: projects.manage
Also: permit inspection final city county
1. Open the project and choose **Permits** in the list at the side.
2. Use **Add a permit**: type, number, city or county, dates and stage.
3. Update the stage as it moves. Set it to Final inspection passed when it passes.

## Add a change order or download the closeout PDF
Page: /admin/projects
Needs: projects.manage
Also: change order extra work credit approve closeout
1. Open the project, choose **Change orders** in the list at the side and use **Draft a change order**. Type what changes, the amount (negative for a credit) and any schedule change.
2. When the customer agrees, type their approval reference and press **Approve change order**.

An approved change order can only be voided. **Closeout PDF** in the same panel downloads the project's closeout.

## Add site photos and sign-offs
Page: /admin/projects
Also: pictures upload photo camera signature completion job
1. Open the project, choose **Files and photos** in the list at the side and use **Add a photo**. On a phone this opens the camera.
2. Add a caption, choose the task if there is one, and tick **Share with the customer** if they may see it.

Sign-offs are on the same page: type the name and draw the signature. Photos are JPEG, PNG or WebP, up to 3 MB.

## Put subcontractors or suppliers on a project
Page: /admin/projects
Needs: purchasing.manage
Also: add vendor to job trade scope several subcontractors assign subcontractor remove
1. Open the project, choose **Subcontractors** in the list at the side and open **Add a subcontractor or supplier**.
2. Tick one or more. The trade and scope you type go to each of them, and you can change them one by one afterwards.
3. Press **Add to project**.

Open a name in the same list to change the trade and scope or to use **Remove from project**.

## Attach files to a project
Page: /admin/projects
Also: documents plans upload project files
Open the project, choose **Files and photos** in the list at the side, then choose the file under **Attach a file** and press **Attach**. It is staff only unless you tick **Share with the customer**.
