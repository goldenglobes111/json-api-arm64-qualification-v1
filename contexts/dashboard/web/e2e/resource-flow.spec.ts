import { test, expect } from "@playwright/test";

test("resource server search, sorting and pagination", async ({ page, request }) => {
  const created = await request.post("/api/users", { data: { name: "Browser fixture" } });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  try {
    for (let i = 1; i <= 27; i++) {
      const res = await request.post("/api/todos", {
        data: { userId: id, title: "Browser fixture " + String(i).padStart(2, "0") },
      });
      expect(res.status()).toBe(201);
    }
    await page.goto("/todos");
    await expect(page.getByRole("heading", { name: "Todos", exact: true })).toBeVisible();
    const search = page.getByRole("textbox", { name: "Search records" });
    const currentPage = page.getByRole("radio", { name: "Current page" });
    const allRecords = page.getByRole("radio", { name: "All records" });
    await expect(currentPage).toBeChecked();
    await expect(page.getByText("Search only the records on this page.", { exact: true })).toBeVisible();
    await search.fill("Browser fixture");
    await page.getByText("All records", { exact: true }).click();
    await expect(allRecords).toBeChecked();
    await expect(page.getByText("Search across all records in the database.", { exact: true })).toBeVisible();
    await allRecords.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(currentPage).toBeChecked();
    await expect(search).toHaveValue("Browser fixture");
    await expect(page.getByText("Search only the records on this page.", { exact: true })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(allRecords).toBeChecked();
    await expect(page.getByText("27 items in database")).toBeVisible();
    await page.getByTitle("Next page").click();
    await expect(page.getByText("Browser fixture 27", { exact: true })).toBeVisible();
    await page.getByPlaceholder("Search...").fill("Browser fixture 01");
    await expect(page.getByText("1 item in database")).toBeVisible();
    await expect(page.getByText("Browser fixture 01", { exact: true })).toBeVisible();
    await page.getByPlaceholder("Search...").fill("Browser fixture");
    await expect(page.getByText("27 items in database")).toBeVisible();
    await page.getByRole("columnheader", { name: "Title" }).click();
    await expect(page.getByRole("row").nth(1)).toContainText("Browser fixture 01");
    await page.getByRole("columnheader", { name: "Title" }).click();
    await expect(page.getByRole("row").nth(1)).toContainText("Browser fixture 27");
  } finally {
    await request.delete("/api/users/" + id);
  }
});

test("mobile sidebar and populated resource controls fit the viewport", async ({ page, request }) => {
  const user = await request.post("/api/users", {
    data: { name: "Mobile fixture with long name", email: "mobile-fixture@example.test" },
  });
  expect(user.status()).toBe(201);
  const { id } = await user.json();
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/todos");
    await expect(page.getByRole("heading", { name: "Todos", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    await page.getByRole("link", { name: "Users", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Users", exact: true })).toBeVisible();
    await page.getByPlaceholder("Search...").fill("Mobile fixture with long name");
    await page.getByText("All records", { exact: true }).click();
    await expect(page.getByRole("row").filter({ hasText: "Mobile fixture with long name" })).toBeVisible();
    expect(await page.locator("main").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  } finally {
    await request.delete("/api/users/" + id);
  }
});

test("browser todo creation and editing persist to the REST API", async ({ page, request }) => {
  const user = await request.post("/api/users", { data: { name: "Browser CRUD owner" } });
  expect(user.status()).toBe(201);
  const { id } = await user.json();
  try {
    await page.goto("/todos");
    await page.getByRole("button", { name: "Add Todos" }).click();
    await page.locator("#title").fill("Browser CRUD target");
    await page.locator("#userId").click();
    await page.getByRole("searchbox").fill(String(id));
    await page.getByRole("button", { name: "#" + id + " — Browser CRUD owner", exact: true }).click();
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect
      .poll(async () => (await (await request.get("/api/todos?title=Browser%20CRUD%20target")).json()).total)
      .toBe(1);
    await page.getByPlaceholder("Search...").fill("Browser CRUD target");
    await page.getByText("All records", { exact: true }).click();
    const row = page.getByRole("row").filter({ hasText: "Browser CRUD target" });
    await expect(row).toBeVisible();
    await row.getByTitle("Edit").click();
    await expect(page.locator("#edit-userId")).toContainText("#" + id + " — Browser CRUD owner");
    await page.locator("#edit-title").fill("Browser CRUD target updated");
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect(page.getByRole("row").filter({ hasText: "Browser CRUD target updated" })).toBeVisible();
    await page.getByRole("row").filter({ hasText: "Browser CRUD target updated" }).getByTitle("Delete").click();
    await page.locator('[data-slot="dialog-content"]').getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.locator('[data-slot="dialog-content"]')).toHaveCount(0);
    await expect
      .poll(async () => (await (await request.get("/api/todos?title=Browser%20CRUD%20target%20updated")).json()).total)
      .toBe(0);
  } finally {
    await request.delete("/api/users/" + id);
  }
});
