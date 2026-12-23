import UIKit
import XCTest
@testable import MyGarage

private let carID = UUID(uuidString: "AAAAAAAA-0000-4000-8000-000000000001")!
private let car = Vehicle(id: carID, name: "Panda", kind: "car", fuel: "petrol", startKm: 50000, startDay: "2025-01-01")

/// The same cases as server/test/logic.test.js: the app and the site must work things out the same way.
final class PlannerTests: XCTestCase {
    func testDaysAndMonths() {
        XCTAssertEqual(Day.add("2026-01-31", months: 1), "2026-02-28")
        XCTAssertEqual(Day.add("2028-01-31", months: 1), "2028-02-29")
        XCTAssertEqual(Day.add("2026-11-15", months: 14), "2028-01-15")
        XCTAssertEqual(Day.add("2026-03-10", months: -3), "2025-12-10")
        XCTAssertEqual(Day.between("2026-03-28", "2026-03-30"), 2)
        XCTAssertEqual(Day.add("2026-12-31", days: 1), "2027-01-01")
        XCTAssertTrue(Day.isDay("2026-02-28"))
        XCTAssertTrue(Day.isDay("2028-02-29"))
        XCTAssertFalse(Day.isDay("2026-02-30"))
        XCTAssertFalse(Day.isDay("2026-02-29"))
        XCTAssertFalse(Day.isDay("2026-13-01"))
        XCTAssertFalse(Day.isDay(nil))
    }

    func testTheOilsOfAFourWheelDriveAreItemsWithATypicalInterval() {
        XCTAssertEqual(Catalog.itemName("frontDiffOil"), "Olio differenziale anteriore")
        XCTAssertEqual(Catalog.itemName("transferOil"), "Olio ripartitore")
        XCTAssertEqual(Catalog.itemName("rearDiffOil"), "Olio differenziale posteriore")
        for key in ["frontDiffOil", "transferOil", "rearDiffOil"] {
            let usual = Catalog.typicalInterval(kind: "car", fuel: "diesel", item: key)
            XCTAssertEqual(usual?.km, 60000, key)
            XCTAssertEqual(usual?.months, 48, key)
            // Not every car has them: they are not on the plan a new vehicle starts with.
            XCTAssertFalse(Catalog.defaultPlan(kind: "car", fuel: "diesel").contains { $0.key == key })
        }
        // A repair done when something breaks has no interval.
        XCTAssertNil(Catalog.typicalInterval(kind: "car", fuel: "diesel", item: "turbo"))
        XCTAssertEqual(Set(Catalog.items.map(\.key)).count, Catalog.items.count)
        XCTAssertEqual(Set(Catalog.items.map(\.name)).count, Catalog.items.count)
    }

    func testANewVehicleGetsAPlanThatFitsIt() {
        func keys(_ kind: String, _ fuel: String) -> [String] { Catalog.defaultPlan(kind: kind, fuel: fuel).map(\.key) }
        XCTAssertTrue(keys("car", "diesel").contains("fuelFilter"))
        XCTAssertFalse(keys("car", "diesel").contains("sparkPlugs"))
        // The service includes oil and oil filter: three items due together would only repeat themselves.
        XCTAssertFalse(keys("car", "petrol").contains("oil"))
        XCTAssertFalse(keys("moto", "petrol").contains("oilFilter"))
        XCTAssertTrue(keys("car", "lpg").contains("gasFilter"))
        XCTAssertTrue(keys("moto", "petrol").contains("chain"))
        XCTAssertTrue(keys("scooter", "petrol").contains("cvtBelt"))
        for kind in ["car", "moto", "scooter", "van"] {
            for fuel in ["petrol", "diesel", "electric", "lpg"] {
                for entry in Catalog.defaultPlan(kind: kind, fuel: fuel) {
                    XCTAssertNotNil(Catalog.itemName(entry.key), entry.key)
                    XCTAssertTrue(entry.km != nil || entry.months != nil, "\(entry.key) has an interval")
                }
            }
        }
    }

    func testKmAndPace() {
        let readings = [Reading(vehicle: carID, day: "2025-07-01", km: 55000), Reading(vehicle: carID, day: "2026-01-01", km: 60000)]
        let jobs = [Job(vehicle: carID, day: "2025-10-01", km: 57500), Job(vehicle: UUID(), day: "2026-01-02", km: 999_999)]
        XCTAssertEqual(Planner.currentKm(car, readings: readings, jobs: jobs), 60000)
        XCTAssertEqual(try XCTUnwrap(Planner.kmPerDay(car, readings: readings, jobs: jobs)), 10000 / 365, accuracy: 1e-9)
        XCTAssertNil(Planner.kmPerDay(car, readings: [], jobs: []))
        XCTAssertNil(Planner.kmPerDay(car, readings: [Reading(vehicle: carID, day: "2025-01-05", km: 50100)], jobs: []), "too close together")
        XCTAssertNil(Planner.currentKm(Vehicle(id: carID), readings: [], jobs: []))
    }

    func testWhenAPlanEntryWasLastDone() {
        var task = PlanItem(vehicle: carID, kind: "oil", everyKm: 15000, everyMonths: 12)
        task.lastDay = "2025-02-01"
        task.lastKm = 51000
        XCTAssertEqual(Planner.lastDone(task, jobs: [], vehicle: nil), LastDone(day: "2025-02-01", km: 51000))
        let j1 = Job(vehicle: carID, day: "2025-09-01", km: 56000, items: ["service", "oil"])
        let jobs = [j1, Job(vehicle: carID, day: "2025-06-01", km: 54000, items: ["oil"]), Job(vehicle: carID, day: "2025-12-01", km: 59000, items: ["tyres"])]
        XCTAssertEqual(Planner.lastDone(task, jobs: jobs, vehicle: nil), LastDone(day: "2025-09-01", km: 56000, job: j1.id))
        // A job older than what the entry says does not count.
        var newer = task
        newer.lastDay = "2025-10-01"
        newer.lastKm = 57000
        XCTAssertEqual(Planner.lastDone(newer, jobs: jobs, vehicle: nil), LastDone(day: "2025-10-01", km: 57000))
        // Nothing written and no job: from when the vehicle was added, as a guess; an old job entered later wins.
        let bare = PlanItem(vehicle: carID, kind: "tyres", everyKm: 40000)
        XCTAssertEqual(Planner.lastDone(bare, jobs: [], vehicle: car), LastDone(day: "2025-01-01", km: 50000, assumed: true))
        let old = Job(vehicle: carID, day: "2024-05-01", km: 41000, items: ["tyres"])
        XCTAssertEqual(Planner.lastDone(bare, jobs: [old], vehicle: car)?.job, old.id)
        XCTAssertNil(Planner.lastDone(bare, jobs: [], vehicle: nil))
        // An entry of the user's is found by its id, whatever the case.
        let custom = PlanItem(id: UUID(uuidString: "aaaaaaaa-1111-4111-8111-111111111111")!, vehicle: carID, kind: "custom", name: "Tappi", everyKm: 1000)
        XCTAssertEqual(Planner.taskKey(custom), "AAAAAAAA-1111-4111-8111-111111111111")
        let j4 = Job(vehicle: carID, day: "2025-01-01", km: 1, items: ["aaaaaaaa-1111-4111-8111-111111111111"])
        XCTAssertEqual(Planner.lastDone(custom, jobs: [j4], vehicle: nil)?.job, j4.id)
    }

    func testAPlanEntryIsDueByKmOrByTime() throws {
        var task = PlanItem(vehicle: carID, kind: "service", everyKm: 15000, everyMonths: 12)
        task.lastDay = "2026-01-10"
        task.lastKm = 60000
        func state(km: Int?, rate: Double? = nil, today: String) -> TaskState {
            Planner.taskState(task, jobs: [], km: km, rate: rate, today: today, vehicle: nil)
        }
        let ok = state(km: 66000, rate: 30, today: "2026-06-10")
        XCTAssertEqual(ok.dueKm, 75000)
        XCTAssertEqual(ok.dueDay, "2027-01-10")
        XCTAssertEqual(ok.kmLeft, 9000)
        XCTAssertEqual(ok.status, .ok)
        // 9,000 km at 30 a day: in 300 days, after the date: the date comes first.
        XCTAssertEqual(ok.predicted, Day.add("2026-06-10", days: 300))
        XCTAssertEqual(ok.when, "2027-01-10")
        // Time used (151 of 365 days) is more than km used (6,000 of 15,000).
        XCTAssertEqual(try XCTUnwrap(ok.used), 151.0 / 365, accuracy: 1e-9)
        XCTAssertEqual(state(km: 74000, today: "2026-06-10").status, .soon)
        XCTAssertEqual(state(km: 75200, today: "2026-06-10").status, .overdue)
        XCTAssertEqual(state(km: 61000, today: "2027-01-11").status, .overdue)
        XCTAssertEqual(state(km: 61000, today: "2026-12-20").status, .soon)
        // Fast driver: the km come before the date.
        XCTAssertEqual(state(km: 74000, rate: 200, today: "2026-03-01").when, Day.add("2026-03-01", days: 5))
        var unknown = task
        unknown.lastDay = nil
        unknown.lastKm = nil
        XCTAssertEqual(Planner.taskState(unknown, jobs: [], km: 1, rate: nil, vehicle: nil).status, .unknown)
        var paused = task
        paused.paused = true
        XCTAssertEqual(Planner.taskState(paused, jobs: [], km: 99999, rate: nil, vehicle: nil).status, .paused)
    }

    func testDeadlines() {
        let today = "2026-12-22"
        XCTAssertEqual(Planner.deadlineState(Deadline(vehicle: carID, kind: "tax", due: "2026-12-01"), today: today).status, .overdue)
        XCTAssertEqual(Planner.deadlineState(Deadline(vehicle: carID, kind: "tax", due: "2027-01-10"), today: today).status, .soon)
        var week = Deadline(vehicle: carID, kind: "tax", due: "2027-01-10")
        week.remindDays = 7
        XCTAssertEqual(Planner.deadlineState(week, today: today).status, .ok)
        var done = Deadline(vehicle: carID, kind: "tax", due: "2027-01-10")
        done.done = true
        XCTAssertEqual(Planner.deadlineState(done, today: today).status, .done)
        XCTAssertEqual(Planner.nextDue(Deadline(vehicle: carID, kind: "tax", due: "2026-02-28", everyMonths: 12)), "2027-02-28")
        XCTAssertNil(Planner.nextDue(Deadline(vehicle: carID, kind: "tax", due: "2026-02-28")))
    }

    func testTheAgendaPutsOverdueFirstAndTheServiceIsTheHeadline() {
        let gone = Vehicle(name: "Vecchia")
        var archived = gone
        archived.archived = true
        func task(_ kind: String, km: Int?, months: Int?) -> PlanItem {
            var t = PlanItem(vehicle: carID, kind: kind, everyKm: km, everyMonths: months)
            t.lastKm = 50000
            t.lastDay = "2025-01-01"
            return t
        }
        let a = task("tyres", km: 40000, months: nil)
        let b = task("service", km: 15000, months: 12)
        var c = task("brakeFluid", km: nil, months: 24)
        c.lastKm = nil
        var d = PlanItem(vehicle: gone.id, kind: "oil", everyKm: 1)
        d.lastKm = 0
        let e = Deadline(vehicle: carID, kind: "insurance", due: "2027-01-05")
        var f = Deadline(vehicle: carID, kind: "tax", due: "2027-06-01")
        f.done = true
        let readings = [Reading(vehicle: carID, day: "2026-12-01", km: 63000)]
        let list = Planner.agenda(vehicles: [car, archived], tasks: [a, b, c, d], deadlines: [e, f], jobs: [], readings: readings, today: "2026-12-22")
        XCTAssertEqual(list.map(\.id), [b.id, c.id, e.id, a.id])
        XCTAssertEqual(list.first?.status, .overdue)
        XCTAssertEqual(Planner.headline(car, tasks: [a, b, c, d], deadlines: [e, f], jobs: [], readings: readings, today: "2026-12-22")?.id, b.id)
    }

    func testSpending() throws {
        var ordinary = Job(vehicle: carID, day: "2026-11-03")
        ordinary.cost = 200
        var extra = Job(vehicle: carID, day: "2026-05-03", type: "extraordinary")
        extra.cost = 900
        let free = Job(vehicle: carID, day: "2026-05-03")
        let list = Planner.costs(jobs: [ordinary, extra, free], expenses: [
            Expense(vehicle: carID, day: "2026-12-01", category: "insurance", amount: 400),
            Expense(vehicle: carID, day: "2025-01-01", category: "weird", amount: 50),
        ])
        XCTAssertEqual(list.count, 4)
        let sum = Planner.totals(list)
        XCTAssertEqual(sum.all, 1550)
        XCTAssertEqual(sum.groups.first, Amount(key: "extraordinary", amount: 900))
        XCTAssertEqual(sum.groups.first { $0.key == "other" }?.amount, 50)
        XCTAssertEqual(sum.byVehicle[carID], 1550)
        let months = Planner.monthly(list, today: "2026-12-22")
        XCTAssertEqual(months.count, 12)
        XCTAssertEqual(months[11], Amount(key: "2026-12", amount: 400))
        XCTAssertEqual(months[4].amount, 900)
        XCTAssertEqual(try XCTUnwrap(Planner.costPerKm(list, rate: 10000 / 365, today: "2026-12-22")), 1500.0 / 10000, accuracy: 1e-9)
        XCTAssertNil(Planner.costPerKm(list, rate: nil))
        XCTAssertNotNil(Catalog.spendGroups.first { $0.key == "insurance" })
    }

    func testTheNextInspection() {
        XCTAssertEqual(Planner.nextInspection(registered: "2024-03-15", today: "2026-12-22"), "2028-03-15")
        XCTAssertEqual(Planner.nextInspection(registered: "2019-03-15", today: "2026-12-22"), "2027-03-15")
        XCTAssertEqual(Planner.nextInspection(registered: "2019-03-15", today: "2027-03-16"), "2029-03-15")
        XCTAssertNil(Planner.nextInspection(registered: nil))
    }

    func testNumbersAndMoneyInItalian() {
        XCTAssertEqual(Format.grouped(2800), "2.800")
        XCTAssertEqual(Format.grouped(1_234_567), "1.234.567")
        XCTAssertEqual(Format.km(86200), "86.200 km")
        XCTAssertEqual(Format.int("86.200"), 86200)
        XCTAssertEqual(Format.amount("210,50"), 210.5)
        XCTAssertEqual(Format.amount("1.234,5"), 1234.5)
        XCTAssertNil(Format.int("tanti"))
    }
}

@MainActor
final class GarageTests: XCTestCase {
    private var roots: [URL] = []

    override func tearDown() async throws {
        for root in roots { try? FileManager.default.removeItem(at: root) }
    }

    private func garage() -> Garage {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        roots.append(root)
        return Garage(root: root)
    }

    private func image(_ color: UIColor) -> UIImage {
        UIGraphicsImageRenderer(size: CGSize(width: 40, height: 40)).image { context in
            color.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 40, height: 40))
        }
    }

    func testEverythingSurvivesARestart() throws {
        let g = garage()
        let v = Vehicle(name: "Panda", make: "Fiat", model: "Panda", startKm: 80000, startDay: "2025-01-01")
        g.save(v)
        g.addTypicalPlan(to: v)
        let photo = try XCTUnwrap(g.store(image: image(.red)))
        let pdf = try XCTUnwrap(g.store(data: Data("%PDF-1.4\n%%EOF".utf8), type: "pdf", name: "fattura.pdf"))
        var job = Job(vehicle: v.id, day: "2025-11-05", km: 86200, items: ["service", "oil", "oilFilter"])
        job.cost = 210.5
        job.files = [photo, pdf]
        g.save(job)
        g.save(Reading(vehicle: v.id, day: "2026-12-01", km: 92000))

        let again = Garage(root: g.root)
        XCTAssertEqual(again.vehicles.map(\.title), ["Panda"])
        XCTAssertEqual(again.plan(of: v).count, Catalog.defaultPlan(kind: "car", fuel: "petrol").count)
        XCTAssertEqual(again.jobs.first?.files, [photo, pdf])
        XCTAssertEqual(again.jobs.first?.cost, 210.5)
        XCTAssertEqual(again.km(of: v), 92000)
        XCTAssertTrue(again.hasFile(photo.fileName))
        XCTAssertTrue(again.hasFile(pdf.fileName))
        XCTAssertNotNil(again.thumbnail(of: photo))
        // The service done in the job counts for the plan: it is due 15,000 km later.
        let service = try XCTUnwrap(again.plan(of: v).first { $0.kind == "service" })
        XCTAssertEqual(again.state(of: service).dueKm, 101_200)
    }

    func testAFileTakenOffAJobLeavesTheDisk() throws {
        let g = garage()
        let v = Vehicle(name: "Moto", kind: "moto")
        g.save(v)
        let photo = try XCTUnwrap(g.store(image: image(.blue)))
        var job = Job(vehicle: v.id, day: "2026-01-10", items: ["chain"])
        job.files = [photo]
        g.save(job)
        job.files = []
        g.save(job)
        XCTAssertFalse(g.hasFile(photo.fileName))
    }

    func testDeletingAVehicleTakesEverythingOfItsAway() throws {
        let g = garage()
        let v = Vehicle(name: "Panda")
        let other = Vehicle(name: "Vespa", kind: "scooter")
        g.save(v)
        g.save(other)
        g.addTypicalPlan(to: v)
        g.addTypicalPlan(to: other)
        let pdf = try XCTUnwrap(g.store(data: Data("%PDF-1.4\n%%EOF".utf8), type: "pdf", name: nil))
        var expense = Expense(vehicle: v.id, day: "2026-12-01", category: "tax", amount: 180)
        expense.files = [pdf]
        g.save(expense)
        g.save(Deadline(vehicle: v.id, kind: "tax", due: "2027-12-31", everyMonths: 12))
        g.delete(v)
        XCTAssertNil(g.vehicle(v.id))
        XCTAssertTrue(g.tasks.allSatisfy { $0.vehicle == other.id })
        XCTAssertTrue(g.expenses.isEmpty)
        XCTAssertTrue(g.deadlines.isEmpty)
        XCTAssertFalse(g.hasFile(pdf.fileName))
        XCTAssertEqual(g.pendingDeletes.map(\.kind), ["vehicles"])
        XCTAssertFalse(g.plan(of: other).isEmpty)
    }

    func testPayingADeadlineMakesTheExpenseAndMovesTheDay() throws {
        let g = garage()
        let v = Vehicle(name: "Panda")
        g.save(v)
        let insurance = Deadline(vehicle: v.id, kind: "insurance", due: "2027-01-15", everyMonths: 12)
        g.save(insurance)
        g.pay(insurance, day: "2027-01-10", amount: 412.3)
        XCTAssertEqual(g.expenses.first?.amount, 412.3)
        XCTAssertEqual(g.expenses.first?.category, "insurance")
        XCTAssertEqual(g.deadlines.first?.due, "2028-01-15")
        XCTAssertEqual(g.deadlines.first?.amount, 412.3)
        // One that does not come back is closed.
        let once = Deadline(vehicle: v.id, kind: "custom", name: "Collaudo gancio", due: "2027-03-01")
        g.save(once)
        g.pay(once, day: "2027-02-20", amount: nil)
        XCTAssertEqual(g.deadlines.first { $0.id == once.id }?.done, true)
        XCTAssertEqual(g.expenses.count, 1)
    }

    func testOldOrPartialFilesStillRead() throws {
        let json = """
        {"vehicles":[{"id":"aaaaaaaa-0000-4000-8000-000000000009","name":"Vecchia","updated":"2025-11-19T10:40:10Z","futuro":1},{"rotto":true}],
         "jobs":[{"id":"BBBBBBBB-0000-4000-8000-000000000001","vehicle":"AAAAAAAA-0000-4000-8000-000000000009","day":"2025-03-01","cost":"120,50"}]}
        """
        let lists = try Garage.decoder.decode(Lists.self, from: Data(json.utf8))
        XCTAssertEqual(lists.vehicles.map(\.name), ["Vecchia"])
        XCTAssertEqual(lists.jobs.first?.vehicle, UUID(uuidString: "AAAAAAAA-0000-4000-8000-000000000009"))
        XCTAssertEqual(lists.jobs.first?.cost, 120.5)
        XCTAssertEqual(lists.vehicles.first?.updated.ms, 1_763_548_810_000)
    }

    /// The same JSON the server keeps, there and back.
    func testDatesGoToTheServerWithTheirMilliseconds() throws {
        let date = Date(timeIntervalSince1970: 1_763_548_810.345)
        XCTAssertEqual(Garage.isoString(date), "2025-11-19T10:40:10.345Z")
        XCTAssertEqual(Garage.isoDate("2025-11-19T10:40:10.345Z")?.ms, 1_763_548_810_345)
        XCTAssertEqual(Garage.isoDate("2025-11-19T10:40:10Z")?.ms, 1_763_548_810_000)
    }

    func testAnOlderCopyNeverWins() throws {
        let g = garage()
        var v = Vehicle(name: "Panda blu")
        g.save(v)
        v = try XCTUnwrap(g.vehicle(v.id))
        var old = v
        old.name = "Panda"
        old.updated = v.updated.addingTimeInterval(-0.001)
        var remote = Lists()
        remote.vehicles = [old]
        g.applyRemote(remote, deleted: [])
        XCTAssertEqual(g.vehicle(v.id)?.name, "Panda blu")
        g.applyRemote(Lists(), deleted: [Tombstone(kind: "vehicles", id: v.id, at: v.updated.addingTimeInterval(-1))])
        XCTAssertNotNil(g.vehicle(v.id))
        g.applyRemote(Lists(), deleted: [Tombstone(kind: "vehicles", id: v.id, at: v.updated.addingTimeInterval(1))])
        XCTAssertNil(g.vehicle(v.id))
    }
}

/// Two simulated phones through the test server the workflow starts (MG_TEST_SERVER).
@MainActor
final class SyncTests: XCTestCase {
    private var roots: [URL] = []

    override func tearDown() async throws {
        for root in roots { try? FileManager.default.removeItem(at: root) }
    }

    private func phone(_ name: String) -> (Garage, SyncService) {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        roots.append(root)
        let garage = Garage(root: root)
        let defaults = UserDefaults(suiteName: "sync-test-\(name)-\(UUID().uuidString)")!
        return (garage, SyncService(garage: garage, defaults: defaults, keychain: "sync-test-\(name)-\(UUID().uuidString)"))
    }

    private func image(_ color: UIColor) -> UIImage {
        UIGraphicsImageRenderer(size: CGSize(width: 40, height: 40)).image { context in
            color.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 40, height: 40))
        }
    }

    /// A new server: the first sign-in asks for the account, then the app creates it.
    func testTheAppCreatesTheAccountOfANewServer() async throws {
        guard let address = ProcessInfo.processInfo.environment["MG_TEST_NEW_SERVER"] else {
            throw XCTSkip("No new test server")
        }
        let (garage, sync) = phone("new")
        garage.save(Vehicle(name: "Panda"))
        do {
            try await sync.connect(address: address, user: "nuovo", password: "password di prova")
            XCTFail("A new server has no account to sign in to")
        } catch SyncService.SyncError.needsAccount {
        }
        XCTAssertFalse(sync.isOn)
        try await sync.connect(address: address, user: "nuovo", password: "password di prova", create: true)
        XCTAssertTrue(sync.isOn)
        XCTAssertNil(sync.error)
        let (other, otherSync) = phone("other")
        do {
            try await otherSync.connect(address: address, user: "nuovo", password: "sbagliata!!")
            XCTFail("Wrong password")
        } catch SyncService.SyncError.needsAccount {
            XCTFail("The server has an account now")
        } catch {
        }
        try await otherSync.connect(address: address, user: "Nuovo", password: "password di prova")
        XCTAssertEqual(other.vehicles.map(\.name), ["Panda"])
    }

    /// A phone already connected makes the code (as its QR shows it), another phone uses it, once.
    func testAConnectedPhoneMakesTheCodeForAnother() async throws {
        let env = ProcessInfo.processInfo.environment
        guard let address = env["MG_TEST_SERVER"], let password = env["MG_TEST_PASSWORD"] else {
            throw XCTSkip("No test server")
        }
        let (_, first) = phone("first")
        try await first.connect(address: address, user: "ci", password: password)
        let made = try await first.makeLink()
        XCTAssertGreaterThan(made.expires, Date().addingTimeInterval(8 * 60))
        let link = try XCTUnwrap(made.url.flatMap(SyncService.LinkRequest.init))
        XCTAssertEqual(link.code, made.code)
        XCTAssertNil(SyncService.LinkRequest(try XCTUnwrap(URL(string: "mygarage://link?server=\(address)&code=CORTO"))))
        XCTAssertNil(SyncService.LinkRequest(try XCTUnwrap(URL(string: "https://example.org/link?server=\(address)&code=\(made.code)"))))

        let (_, second) = phone("second")
        try await second.connect(address: link.server, code: link.code)
        XCTAssertTrue(second.isOn)
        let (_, again) = phone("again")
        do {
            try await again.connect(address: link.server, code: link.code)
            XCTFail("A code works once")
        } catch {
            XCTAssertFalse(again.isOn)
        }
        // A cancelled code no longer works.
        let cancelled = try await first.makeLink()
        await first.cancelLink()
        let (_, third) = phone("third")
        do {
            try await third.connect(address: address, code: cancelled.code)
            XCTFail("A cancelled code works no more")
        } catch {
            XCTAssertFalse(third.isOn)
        }
    }

    func testTwoPhonesShareTheGarage() async throws {
        let env = ProcessInfo.processInfo.environment
        guard let address = env["MG_TEST_SERVER"], let password = env["MG_TEST_PASSWORD"] else {
            throw XCTSkip("No test server")
        }
        let (a, syncA) = phone("a")
        let (b, syncB) = phone("b")

        let panda = Vehicle(name: "Panda", make: "Fiat", model: "Panda", startKm: 80000, startDay: "2025-01-01")
        a.save(panda)
        a.addTypicalPlan(to: panda)
        let photo = try XCTUnwrap(a.store(image: image(.red)))
        let invoice = try XCTUnwrap(a.store(data: Data("%PDF-1.4\n1 0 obj\n%%EOF".utf8), type: "pdf", name: "fattura.pdf"))
        var job = Job(vehicle: panda.id, day: "2025-11-05", km: 86200, items: ["service", "oil", "oilFilter"])
        job.cost = 210.5
        job.shop = "Officina Rossi"
        job.files = [photo, invoice]
        a.save(job)
        let tax = Deadline(vehicle: panda.id, kind: "tax", due: "2027-03-31", everyMonths: 12)
        a.save(tax)

        try await syncA.connect(address: address, user: "ci", password: password)
        XCTAssertNil(syncA.error)
        try await syncB.connect(address: address, user: "CI", password: password)
        XCTAssertNil(syncB.error)
        XCTAssertEqual(b.vehicle(panda.id)?.title, "Panda")
        XCTAssertEqual(b.plan(of: panda).count, a.plan(of: panda).count)
        XCTAssertEqual(b.jobs.first { $0.id == job.id }?.shop, "Officina Rossi")
        XCTAssertTrue(b.hasFile(photo.fileName))
        XCTAssertTrue(b.hasFile(invoice.fileName))
        XCTAssertEqual(b.fileData(invoice.fileName), a.fileData(invoice.fileName))

        // B pays the tax and updates the km: A follows.
        b.pay(try XCTUnwrap(b.deadlines.first { $0.id == tax.id }), day: "2027-03-20", amount: 180)
        b.save(Reading(vehicle: panda.id, day: "2026-12-20", km: 92000))
        await syncB.sync()
        XCTAssertNil(syncB.error)
        await syncA.sync()
        XCTAssertNil(syncA.error)
        XCTAssertEqual(a.deadlines.first { $0.id == tax.id }?.due, "2028-03-31")
        XCTAssertEqual(a.expenses(of: panda).first?.amount, 180)
        XCTAssertEqual(a.km(of: panda), 92000)

        // A deletes the vehicle: B loses it with all of its records.
        a.delete(try XCTUnwrap(a.vehicle(panda.id)))
        await syncA.sync()
        XCTAssertNil(syncA.error)
        await syncB.sync()
        XCTAssertNil(syncB.error)
        XCTAssertNil(b.vehicle(panda.id))
        XCTAssertTrue(b.plan(of: panda).isEmpty)
        XCTAssertTrue(b.jobs.filter { $0.vehicle == panda.id }.isEmpty)
        XCTAssertTrue(a.pendingDeletes.isEmpty)
    }
}

/// What came with the photo-and-glass look: the typical interval a new plan entry starts with, the
/// papers of a vehicle, the credit of a photo from Wikipedia, and what the instrument says.
@MainActor
final class InstrumentAndPapersTests: XCTestCase {
    private var roots: [URL] = []

    override func tearDown() async throws {
        for root in roots { try? FileManager.default.removeItem(at: root) }
    }

    private func garage() -> Garage {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        roots.append(root)
        return Garage(root: root)
    }

    /// The same cases as server/test/logic.test.js.
    func testTheTypicalIntervalOfAnItem() {
        func pair(_ kind: String, _ fuel: String, _ item: String) -> [Int?]? {
            Catalog.typicalInterval(kind: kind, fuel: fuel, item: item).map { [$0.km, $0.months] }
        }
        XCTAssertEqual(pair("car", "petrol", "service"), [15000, 12])
        XCTAssertEqual(pair("moto", "petrol", "service"), [6000, 12])
        XCTAssertEqual(pair("moto", "petrol", "oil"), [6000, 12], "the oil follows the service")
        XCTAssertEqual(pair("car", "electric", "brakePads"), [60000, nil])
        XCTAssertEqual(pair("car", "petrol", "clutch"), [150000, nil], "not in the plan: the general one")
        XCTAssertNil(pair("car", "petrol", "lights"))
    }

    func testThePapersAndTheCreditOfThePhotoAreRead() throws {
        let json = """
        {"vehicles":[{"id":"AAAAAAAA-0000-4000-8000-000000000001","name":"Panda","updated":"2026-12-22T10:00:00.000Z",
          "photo":{"id":"CCCCCCCC-0000-4000-8000-000000000001","type":"jpg"},"photoCredit":"Foto: Tizio, CC BY-SA 4.0",
          "photoSource":"https://commons.wikimedia.org/wiki/File:Panda.jpg",
          "documents":[{"id":"DDDDDDDD-0000-4000-8000-000000000001","type":"pdf","name":"libretto.pdf","label":"registration"},
                       {"id":"DDDDDDDD-0000-4000-8000-000000000002","type":"jpg","label":"other","title":"Certificato di conformità"},
                       {"rotto":true}]}]}
        """
        let lists = try Garage.decoder.decode(Lists.self, from: Data(json.utf8))
        let v = try XCTUnwrap(lists.vehicles.first)
        XCTAssertEqual(v.photoCredit, "Foto: Tizio, CC BY-SA 4.0")
        XCTAssertEqual(v.photoSource, "https://commons.wikimedia.org/wiki/File:Panda.jpg")
        XCTAssertEqual(v.documents.map { Catalog.documentName($0) }, ["Libretto", "Certificato di conformità"])
        // There and back, as it goes to the server.
        let again = try Garage.decoder.decode(Vehicle.self, from: Garage.encoder.encode(v))
        XCTAssertEqual(again.documents, v.documents)
        XCTAssertEqual(again.photoCredit, v.photoCredit)
    }

    func testAPaperTakenOffAVehicleLeavesTheDisk() throws {
        let g = garage()
        var v = Vehicle(name: "Panda")
        let pdf = try XCTUnwrap(g.store(data: Data("%PDF-1.4\n%%EOF".utf8), type: "pdf", name: "libretto.pdf"))
        v.documents = [FileRef(id: pdf.id, type: pdf.type, name: pdf.name, label: "registration")]
        g.save(v)
        XCTAssertTrue(g.fileNames().contains(pdf.fileName))
        XCTAssertEqual(Garage(root: g.root).vehicle(v.id)?.documents.first?.label, "registration")
        v.documents = []
        g.save(v)
        XCTAssertFalse(g.hasFile(pdf.fileName))
    }

    func testWhatTheInstrumentSays() throws {
        let task = PlanItem(vehicle: carID, kind: "service", everyKm: 15000, everyMonths: 12)
        var s = TaskState(status: .ok)
        s.kmLeft = 3200
        s.dueKm = 87410
        s.daysLeft = 300
        s.dueDay = "2027-10-20"
        // By km: 3.200 km to go, the needle at 11.800 of 15.000 on a scale that ends at 18.000.
        XCTAssertFalse(DialScale.byTime(s))
        let words = GaugeCard.words(task, s)
        XCTAssertEqual(words.big, "3.200")
        XCTAssertEqual(words.unit, "km")
        let scale = try XCTUnwrap(DialScale(task: task, state: s))
        XCTAssertEqual(scale.value, 11800)
        XCTAssertEqual(scale.soon, 13500)
        XCTAssertEqual(scale.angle(scale.due), 60, accuracy: 0.001)
        XCTAssertEqual(scale.angle(99999), 90, accuracy: 0.001)
        XCTAssertEqual(TaskText.short(s), "tra 3.200 km")
        // The date passed and the km not: the time is what counts.
        s.daysLeft = -61
        XCTAssertTrue(DialScale.byTime(s))
        XCTAssertEqual(GaugeCard.words(task, s).big, "2")
        XCTAssertEqual(TaskText.short(s), "in ritardo di 2 mesi")
        // Late by km.
        s.daysLeft = 100
        s.kmLeft = -450
        XCTAssertEqual(GaugeCard.words(task, s).big, "450")
        XCTAssertEqual(TaskText.short(s), "in ritardo di 450 km")
    }
}
