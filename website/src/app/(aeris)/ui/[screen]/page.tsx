import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AccountScreen } from "@/screens/AccountScreen";
import { AddDroneScreen } from "@/screens/AddDroneScreen";
import { AddPartScreen } from "@/screens/AddPartScreen";
import { AddTestScreen } from "@/screens/AddTestScreen";
import { AllPartsScreen } from "@/screens/AllPartsScreen";
import { BatteryScreen } from "@/screens/BatteryScreen";
import { ChangeDroneScreen } from "@/screens/ChangeDroneScreen";
import { CorrectTestScreen } from "@/screens/CorrectTestScreen";
import { DecideScreen } from "@/screens/DecideScreen";
import { DecisionScreen } from "@/screens/DecisionScreen";
import { DevicesScreen } from "@/screens/DevicesScreen";
import { DroneModelScreen } from "@/screens/DroneModelScreen";
import { DroneScreen } from "@/screens/DroneScreen";
import { FlightScreen } from "@/screens/FlightScreen";
import { FleetScreen } from "@/screens/FleetScreen";
import { FleetsScreen } from "@/screens/FleetsScreen";
import { HistoryScreen } from "@/screens/HistoryScreen";
import { ImportScreen } from "@/screens/ImportScreen";
import { LoadScreen } from "@/screens/LoadScreen";
import { InvitationScreen, JoinScreen } from "@/screens/JoinScreen";
import { LabelScreen } from "@/screens/LabelScreen";
import { LabelsScreen } from "@/screens/LabelsScreen";
import { LessonScreen } from "@/screens/LessonScreen";
import { MaintenanceScreen } from "@/screens/MaintenanceScreen";
import { ManyDronesScreen } from "@/screens/ManyDronesScreen";
import { ModelFormScreen } from "@/screens/ModelFormScreen";
import { ModelScreen } from "@/screens/ModelScreen";
import { ModelsScreen } from "@/screens/ModelsScreen";
import { NumbersScreen } from "@/screens/NumbersScreen";
import { OrganisationScreen } from "@/screens/OrganisationScreen";
import { OutcomeScreen } from "@/screens/OutcomeScreen";
import { PartScreen } from "@/screens/PartScreen";
import { PartsScreen } from "@/screens/PartsScreen";
import { PassportScreen } from "@/screens/PassportScreen";
import { PeopleScreen } from "@/screens/PeopleScreen";
import { PersonScreen } from "@/screens/PersonScreen";
import { PhoneBatteryScreen } from "@/screens/PhoneBatteryScreen";
import { ProtocolsScreen } from "@/screens/ProtocolsScreen";
import { PublicPassportScreen } from "@/screens/PublicPassportScreen";
import { RemarkScreen } from "@/screens/RemarkScreen";
import { ReportsScreen } from "@/screens/ReportsScreen";
import { ResultScreen } from "@/screens/ResultScreen";
import { ScanScreen } from "@/screens/ScanScreen";
import { SwapDroneScreen } from "@/screens/SwapDroneScreen";
import { SwapPartScreen } from "@/screens/SwapPartScreen";
import { TypeCodeScreen } from "@/screens/TypeCodeScreen";
import { SharedScreen } from "@/screens/SharedScreen";
import { ShareScreen } from "@/screens/ShareScreen";
import { SignInScreen } from "@/screens/SignInScreen";
import { SwapScreen } from "@/screens/SwapScreen";
import { TestNotPossible } from "@/screens/TestNotPossible";
import { ToDoScreen } from "@/screens/ToDoScreen";
import { WaitingView } from "@/screens/WaitingScreen";
import { WorkQueueScreen } from "@/screens/WorkQueueScreen";
import * as sample from "@/screens/samples";
import { tongue } from "@/server/tongue";
import { text } from "@/text";
import * as save from "../actions";
import { onlyForBuilders } from "../preview";
import { SearchPreview } from "./search";
import { StillTherePreview } from "./still-there";

const { who, now, may, part, model } = sample;
const none = { ...sample.work, items: [], thisWeek: { tests: 0, swaps: 0, decisions: 0 } };
const noDrones = { items: [], counts: { all: 0, good: 0, worn: 0, weak: 0, none: 0 }, withWork: 0 };
const newDrones = { who, may, models: sample.droneModels, fleets: sample.fleet.fleets, limited: false };
const changes = {
  ...{ who, may, fleets: sample.fleet.fleets },
  ...{ rename: save.saveDrone, move: save.saveDrone, use: save.saveDrone },
};
const toDo = { solvers: sample.solvers, mayChange: true, change: save.changeToDo };
const speak = { mayDecide: true, maySpeak: true, write: save.saveOpinion };
const documentActions = { addDocument: save.withdraw, removeDocument: save.withdraw };
const result = {
  ...{ who, now, part, model },
  result: sample.results[0],
  test: sample.fullTest,
  protocol: sample.protocols[0],
  device: sample.source,
  results: sample.results,
};
const untested = {
  ...part,
  health: sample.health(null),
  findings: [],
  latestDecision: null,
  nextTestDue: null,
};

const labelData = { who, now, may, part, onThisComputer: false, replace: save.replaceLabel };
const scanData = { closeHref: "/ui", typeHref: "/ui/scan-type" };
const swapData = {
  ...{ now, drone: sample.drone, slot: sample.drone.slots[0], out: part, volts: sample.volts },
  organisationId: who.organisationId,
};
const passportData = { here: `/p/${sample.label.token}` };
const importData = {
  ...{ who, now, may },
  calibratedUntil: sample.source.calibratedUntil,
  models: sample.types.slice(0, 2),
  confirm: save.confirmImport,
  takeBack: save.takeImportBack,
  register: save.registerFromImport,
};
/** Every screen with the sample data. A real page looks the same: it loads the data, then shows the screen. */
const screens: Record<string, () => ReactNode> = {
  "sign-in": () => <SignInScreen signInHref="/ui/work-queue" />,
  "sign-in-left": () => <SignInScreen signInHref="/ui/work-queue" news="left" />,
  "sign-in-service": () => <SignInScreen signInHref="/ui/work-queue" news="service" />,
  "still-there": () => <StillTherePreview asking="ask">{screens.decide()}</StillTherePreview>,
  "still-there-final": () => <StillTherePreview asking="final">{screens.decide()}</StillTherePreview>,
  "still-there-over": () => <StillTherePreview asking="over">{screens.decide()}</StillTherePreview>,
  "work-queue": () => <WorkQueueScreen who={who} now={now} work={sample.work} />,
  "work-queue-empty": () => <WorkQueueScreen who={{ ...who, toDos: 0 }} now={now} work={none} />,
  "work-queue-new": () => (
    <WorkQueueScreen
      who={{ ...who, toDos: 0, sample: false }}
      now={now}
      work={{ ...none, later: [] }}
      first={{ drones: true, batteries: false, inside: false, tester: false, protocol: false, test: false }}
      invites
    />
  ),
  "work-queue-more": () => (
    <WorkQueueScreen who={{ ...who, toDos: 131 }} now={now} work={{ ...sample.work, next: "more" }} later />
  ),
  "to-do": () => <ToDoScreen {...{ who, now }} item={sample.work.items[1]} {...toDo} />,
  "to-do-slip": () => <ToDoScreen {...{ who, now }} item={sample.slipItem} {...toDo} />,
  "to-do-read": () => (
    <ToDoScreen {...{ who, now }} item={sample.work.items[7]} {...toDo} mayChange={false} />
  ),
  "to-do-given": () => (
    <ToDoScreen {...{ who, now }} item={sample.work.items[6]} {...toDo} mayChange={false} />
  ),
  "to-do-done": () => (
    <ToDoScreen
      {...{ who, now }}
      item={{ ...sample.work.items[1], status: "DISMISSED", dismissReason: "It goes to the museum" }}
      {...toDo}
    />
  ),
  battery: () => (
    <BatteryScreen
      {...{ who, now, may, part, model }}
      tests={sample.tests}
      results={sample.results}
      integrity={sample.integrity}
    />
  ),
  "battery-untested": () => (
    <BatteryScreen
      {...{ who, now, may, model }}
      part={untested}
      tests={[]}
      results={[]}
      integrity={{ ...sample.integrity, records: 1 }}
    />
  ),
  "battery-doubted": () => (
    <BatteryScreen
      {...{ who, now, may, model }}
      part={sample.doubtedPart}
      tests={[...sample.correctedTests.slice(0, 1), ...sample.tests.slice(1)]}
      results={sample.results}
      integrity={sample.integrity}
    />
  ),
  "battery-passport": () => (
    <PassportScreen
      {...{ who, now, may }}
      passport={sample.batteryPassport}
      type={sample.type}
      documents={sample.documents}
    />
  ),
  "parts-all": () => <AllPartsScreen {...{ who, now }} list={sample.allParts} filter={{}} />,
  "parts-all-none": () => (
    <AllPartsScreen
      {...{ who, now }}
      list={{ items: [], next: null, counts: noDrones.counts }}
      filter={{ category: "MOTOR", search: "HT-9" }}
      later
    />
  ),
  search: () => (
    <SearchPreview begin="01" found={{ drones: sample.fleet.list.items.slice(0, 2), parts: sample.changed }}>
      {screens.fleet()}
    </SearchPreview>
  ),
  "search-nothing": () => (
    <SearchPreview begin="ZZ-9" found={{ drones: [], parts: [] }}>
      {screens.fleet()}
    </SearchPreview>
  ),
  "part-motor": () => (
    <PartScreen
      {...{ who, now }}
      part={sample.motorPart}
      history={sample.motorHistory}
      integrity={{ ...sample.integrity, records: 2 }}
    />
  ),
  result: () => <ResultScreen {...result} />,
  "result-old": () => <ResultScreen {...result} result={sample.oldResult} />,
  "result-none": () => <ResultScreen {...result} result={sample.noResult} />,
  history: () => (
    <HistoryScreen
      {...{ who, now }}
      of={{ kind: "part", id: part.id, code: part.code }}
      entries={sample.partHistory}
      next="more"
      older
      integrity={sample.integrity}
    />
  ),
  "battery-twice": () => (
    <BatteryScreen
      {...{ who, now, may, model }}
      part={sample.twicePart}
      tests={sample.tests.slice(0, 1)}
      results={sample.results.slice(0, 1)}
      integrity={sample.integrity}
    />
  ),
  "battery-corrected": () => (
    <BatteryScreen
      {...{ who, now, may, part, model }}
      tests={sample.correctedTests}
      results={sample.results}
      integrity={sample.integrity}
    />
  ),
  correct: () => (
    <CorrectTestScreen
      {...{ part, now }}
      test={sample.correctedTests[2]}
      ratedCapacityAh={model.ratedCapacityAh}
      devices={sample.sources.filter((s) => s.kind === "BENCH_TESTER" && s.active).reverse()}
      protocol={sample.protocol.body}
      correct={save.correctTest}
      takeBack={save.takeTestBack}
    />
  ),
  remark: () => <RemarkScreen {...{ now, who, part }} />,
  "remark-about": () => <RemarkScreen part={part} {...{ now, who }} about={sample.correctedTests[5]} />,
  "add-battery": () => (
    <AddPartScreen
      {...{ who, now, may }}
      models={sample.types}
      check={save.checkNumber}
      find={save.findParts}
      save={save.addPart}
    />
  ),
  "add-battery-no-model": () => (
    <AddPartScreen
      {...{ who, now, may }}
      models={[]}
      check={save.checkNumber}
      find={save.findParts}
      save={save.addPart}
    />
  ),
  numbers: () => (
    <NumbersScreen
      {...{ who, now, may }}
      part={sample.twicePart}
      add={save.saveNumber}
      change={save.saveNumber}
      replace={save.replaceElectronics}
      save={save.changePart}
    />
  ),
  "numbers-read": () => (
    <NumbersScreen
      {...{ who, now }}
      may={["READ"]}
      part={part}
      add={save.saveNumber}
      change={save.saveNumber}
      replace={save.replaceElectronics}
      save={save.changePart}
    />
  ),
  share: () => (
    <ShareScreen
      {...{ who, now, part }}
      partners={sample.partners}
      grants={sample.given.slice(0, 1)}
      find={save.findPartner}
      give={save.give}
      move={save.withdraw}
      end={save.withdraw}
    />
  ),
  "share-first": () => (
    <ShareScreen
      {...{ who, now, part }}
      partners={{ ...sample.partners, items: [] }}
      grants={[]}
      find={save.findPartner}
      give={save.give}
      move={save.withdraw}
      end={save.withdraw}
    />
  ),
  shared: () => (
    <SharedScreen
      {...{ who, now }}
      may={sample.everything}
      partners={sample.partners}
      given={sample.given}
      received={sample.received}
      end={save.withdraw}
      renew={save.newPartnerCode}
    />
  ),
  decide: () => (
    <DecideScreen
      {...{ who, now, model }}
      part={sample.weakPart}
      tests={sample.weakTests}
      results={sample.weakResults}
      alike={[1, 5, 9, 4, 3, 7].map((i) => sample.decisions[i])}
      save={save.saveDecision}
    />
  ),
  "decide-untested": () => (
    <DecideScreen
      {...{ who, now, model }}
      part={untested}
      tests={[]}
      results={[]}
      alike={[]}
      save={save.saveDecision}
    />
  ),
  decision: () => <DecisionScreen {...{ who, now }} decision={sample.failedDecision} {...speak} />,
  "decision-open": () => <DecisionScreen {...{ who, now }} decision={sample.decisions[0]} {...speak} />,
  "decision-replaced": () => (
    <DecisionScreen
      {...{ who, now }}
      decision={{ ...sample.decisions[13], replacedBy: sample.id(914), replaces: sample.id(913), others: [] }}
      {...speak}
    />
  ),
  "decision-bought": () => <DecisionScreen {...{ who, now }} decision={sample.sellersDecision} {...speak} />,
  outcome: () => <OutcomeScreen {...{ who, now }} decision={sample.decisions[2]} save={save.saveOutcome} />,
  lesson: () => (
    <LessonScreen {...{ who, now }} lesson={sample.openLesson} mayAnswer save={save.saveLesson} />
  ),
  "lesson-again": () => (
    <LessonScreen {...{ who, now }} lesson={sample.lessonAgain} mayAnswer save={save.saveLesson} />
  ),
  "lesson-answered": () => (
    <LessonScreen {...{ who, now }} lesson={sample.answeredLesson} mayAnswer save={save.saveLesson} />
  ),
  fleet: () => <FleetScreen {...{ who, now, may }} {...sample.fleet} filter={{}} />,
  "fleet-weak": () => (
    <FleetScreen
      {...{ who, now, may }}
      {...sample.fleet}
      list={{ ...sample.fleet.list, items: sample.fleet.list.items.slice(7, 8) }}
      filter={{ health: "WEAK" }}
    />
  ),
  "fleet-long": () => (
    <FleetScreen {...{ who, now, may }} {...sample.longFleet} filter={{ search: "AX" }} later />
  ),
  "fleet-empty": () => (
    <FleetScreen
      {...{ who, now, may }}
      fleets={[]}
      filter={{}}
      list={{ ...sample.fleet.list, ...noDrones }}
    />
  ),
  "fleet-nothing": () => (
    <FleetScreen
      {...{ who, now, may }}
      {...sample.fleet}
      filter={{ search: "ZZ-9" }}
      list={{ ...sample.fleet.list, ...noDrones }}
    />
  ),
  "add-drone": () => <AddDroneScreen {...newDrones} save={save.addDrone} />,
  "add-drone-no-model": () => <AddDroneScreen {...newDrones} models={[]} save={save.addDrone} />,
  "add-drones": () => <ManyDronesScreen {...newDrones} save={save.addDrones} />,
  "change-drone": () => <ChangeDroneScreen {...changes} drone={sample.drone} />,
  "change-drone-out": () => <ChangeDroneScreen {...changes} drone={sample.oldDrone} />,
  "drone-model": () => <DroneModelScreen who={who} save={save.saveDroneModel} />,
  "drone-model-change": () => (
    <DroneModelScreen who={who} model={sample.droneModels[1]} save={save.saveDroneModel} />
  ),
  drone: () => (
    <DroneScreen
      {...{ who, now, may }}
      drone={sample.drone}
      history={sample.history}
      integrity={sample.integrity}
    />
  ),
  "drone-two": () => (
    <DroneScreen
      {...{ who, now, may }}
      drone={sample.sprayer}
      history={sample.history.slice(1, 2)}
      integrity={{ ...sample.integrity, records: 1 }}
    />
  ),
  "drone-out": () => (
    <DroneScreen
      {...{ who, now, may }}
      drone={sample.oldDrone}
      history={sample.history.slice(2)}
      integrity={sample.integrity}
    />
  ),
  flight: () => <FlightScreen {...{ who, may, drone: sample.drone }} flight={sample.flights.air} />,
  "flight-ground": () => (
    <FlightScreen {...{ who, may, drone: sample.drone }} flight={sample.flights.ground} />
  ),
  "flight-watched": () => (
    <FlightScreen {...{ who, may, drone: sample.drone }} flight={sample.flights.watched} />
  ),
  "flight-stopped": () => (
    <FlightScreen {...{ who, may, drone: sample.drone }} flight={sample.flights.stopped} />
  ),
  "flight-low": () => <FlightScreen {...{ who, may, drone: sample.drone }} flight={sample.flights.low} />,
  "flight-landed": () => (
    <FlightScreen {...{ who, may, drone: sample.drone }} flight={sample.flights.landed} />
  ),
  "flight-real": () => <FlightScreen {...{ who, may, drone: sample.drone }} flight={sample.flights.real} />,
  maintenance: () => <MaintenanceScreen drone={sample.drone} save={save.recordMaintenance} />,
  "drone-history": () => (
    <HistoryScreen
      {...{ who, now }}
      of={{ kind: "drone", id: sample.drone.id, code: sample.drone.code }}
      entries={sample.history}
      next={null}
      older={false}
      integrity={sample.integrity}
    />
  ),
  changes: () => (
    <HistoryScreen
      {...{ who, now }}
      of={{ kind: "organisation" }}
      entries={sample.changes}
      next="more"
      older={false}
    />
  ),
  parts: () => <PartsScreen {...{ who, now }} batteries={sample.batteries} changed={sample.changed} />,
  load: () => (
    <LoadScreen
      {...{ who, now, may }}
      devices={sample.sources.filter((s) => s.active && s.kind === "BENCH_TESTER")}
      protocols={sample.protocols}
      zones={["Asia/Qatar", "UTC", "Asia/Riyadh"]}
      files={{ items: sample.files, next: null }}
      start={save.startImport}
    />
  ),
  "load-first": () => (
    <LoadScreen
      {...{ who, now, may }}
      devices={[]}
      protocols={sample.protocols}
      zones={["Asia/Qatar"]}
      files={{ items: [], next: null }}
      start={save.startImport}
    />
  ),
  import: () => <ImportScreen {...importData} load={sample.load} />,
  "import-read": () => <ImportScreen {...importData} may={["READ", "EVIDENCE_ADD"]} load={sample.load} />,
  "import-list": () => <ImportScreen {...importData} load={sample.batteryList} />,
  "import-added": () => <ImportScreen {...importData} load={sample.loadedFile} />,
  "import-row": () => <ImportScreen {...importData} load={sample.loadedFile} mark={7} later />,
  "import-back": () => <ImportScreen {...importData} load={sample.fileTakenBack} />,
  models: () => (
    <ModelsScreen {...{ who, may }} types={sample.types} next={null} drones={sample.droneModels} />
  ),
  "models-empty": () => <ModelsScreen {...{ who, may }} types={[]} next={null} drones={[]} />,
  model: () => (
    <ModelScreen
      {...{ who, now, may }}
      type={sample.type}
      documents={sample.documents}
      {...documentActions}
    />
  ),
  "model-shared": () => (
    <ModelScreen {...{ who, now, may }} type={sample.types[2]} documents={[]} {...documentActions} />
  ),
  "model-empty": () => (
    <ModelScreen {...{ who, now, may }} type={sample.types[3]} documents={[]} {...documentActions} />
  ),
  "model-new": () => <ModelFormScreen {...{ who, now }} from={null} save={save.saveModel} />,
  "model-change": () => <ModelFormScreen {...{ who, now }} from={sample.type} save={save.saveModel} />,
  reports: () => (
    <ReportsScreen
      {...{ who, now, may }}
      numbers={sample.yearInNumbers}
      decisions={sample.decisions.slice(0, 10)}
      lessons={[sample.openLesson, sample.answeredLesson]}
    />
  ),
  "reports-many": () => (
    <ReportsScreen
      {...{ who, now }}
      may={["READ"]}
      numbers={sample.largeYear}
      decisions={sample.decisions.slice(0, 10)}
      lessons={[]}
    />
  ),
  "reports-empty": () => (
    <ReportsScreen
      {...{ who, now, may }}
      numbers={{
        ...sample.yearInNumbers,
        firstYear: null,
        routes: [],
        reasons: [],
        tests: { added: 0, corrected: 0, takenBack: 0, files: 0 },
      }}
      decisions={[]}
      lessons={[]}
    />
  ),
  people: () => (
    <PeopleScreen
      {...{ who, now }}
      may={[...may, "PEOPLE"]}
      {...sample.staff}
      invite={save.invite}
      withdraw={save.withdraw}
    />
  ),
  person: () => (
    <PersonScreen
      {...{ who, now, may: sample.everything }}
      {...sample.staff}
      member={sample.staff.members[3]}
      save={save.changeMember}
      end={save.endMembership}
    />
  ),
  fleets: () => (
    <FleetsScreen
      {...{ who, may }}
      fleets={sample.staff.fleets}
      add={save.addFleet}
      rename={save.renameFleet}
    />
  ),
  "fleets-empty": () => (
    <FleetsScreen {...{ who, may }} fleets={[]} add={save.addFleet} rename={save.renameFleet} />
  ),
  devices: () => (
    <DevicesScreen
      {...{ who, now, may }}
      sources={sample.sources}
      add={save.addSource}
      change={save.changeSource}
    />
  ),
  protocols: () => (
    <ProtocolsScreen {...{ who, now, may }} protocols={sample.protocols} activate={save.activateProtocol} />
  ),
  "test-not-possible": () => <TestNotPossible part={part} missing="device" maySetUp />,
  organisation: () => (
    <OrganisationScreen
      who={{ ...who, person: sample.me.name, role: text.roles.OWNER.name }}
      me={sample.me}
      rename={save.renameOrganisation}
      open={save.open}
    />
  ),
  account: () => (
    <AccountScreen
      {...{ who, now }}
      me={sample.me}
      signedIn={[
        { began: "2026-12-22T05:12:00Z", seen: now },
        { began: "2026-12-21T21:40:00Z", seen: "2026-12-22T06:31:00Z" },
      ]}
      endOthers={save.endOthers}
      news="changed"
    />
  ),
  join: () => <JoinScreen me={{ ...sample.me, memberships: [] }} create={save.create} />,
  invitation: () => <InvitationScreen me={sample.me} accept={save.accept} />,
  scan: () => <ScanScreen {...scanData} title={text.scan.title} state="looking" />,
  "scan-found": () => <ScanScreen {...scanData} title="" state="found" code="BAT-0142" />,
  "scan-unknown": () => (
    <ScanScreen
      {...scanData}
      title=""
      state="unknown"
      other={{ label: text.scan.maker, href: "/ui/passport" }}
    />
  ),
  "scan-blocked": () => <ScanScreen {...scanData} title="" state="blocked" />,
  "scan-type": () => <TypeCodeScreen purpose={{}} />,
  "scan-type-nothing": () => <TypeCodeScreen purpose={{}} code="7Q2M 9XKD" found={[]} />,
  "scan-type-several": () => (
    <TypeCodeScreen
      purpose={{}}
      code="HT-882"
      found={["0142", "0144", "0097"].map((n) => ({ part: sample.summary(n), href: "/ui/phone-battery" }))}
    />
  ),
  "phone-battery": () => <PhoneBatteryScreen {...{ part, now, may }} organisationId={who.organisationId} />,
  "phone-battery-shelf": () => (
    <PhoneBatteryScreen
      {...{ now, may }}
      part={sample.spare({ health: null, latestDecision: sample.decisions[0] })}
      organisationId={who.organisationId}
    />
  ),
  "phone-test": () => (
    <AddTestScreen
      {...{ now, who, part }}
      ratedCapacityAh={model.ratedCapacityAh}
      devices={[
        sample.source,
        { ...sample.source, id: sample.id(52), name: "Bench 1", calibratedUntil: "2026-11-30" },
      ]}
      protocol={sample.protocol}
      last={part.health}
      before={sample.tests[0].values}
    />
  ),
  "phone-photo": () => <RemarkScreen {...{ now, who, part }} photo />,
  "phone-drones": () => (
    <SwapDroneScreen may={may} part={sample.spare()} drones={sample.fleet.list.items.slice(0, 7)} />
  ),
  "phone-shelf": () => (
    <SwapPartScreen
      {...{ may, drone: sample.drone }}
      slot={sample.drone.slots[0]}
      shelf={["0144", "0163", "0150", "0097", "0110"].map((n) => sample.summary(n))}
    />
  ),
  "phone-shelf-empty": () => (
    <SwapPartScreen {...{ may, drone: sample.sprayer }} slot={sample.sprayer.slots[2]} shelf={[]} />
  ),
  "phone-first-battery": () => (
    <SwapPartScreen {...{ may, drone: sample.oldDrone }} slot={sample.oldDrone.slots[0]} shelf={[]} />
  ),
  "phone-place": () => (
    <SwapPartScreen {...{ may, drone: sample.drone }} slot={null} category="MOTOR" shelf={[]} />
  ),
  "phone-swap": () => <SwapScreen {...swapData} next={sample.spare()} />,
  "phone-swap-moved": () => (
    <SwapScreen
      {...swapData}
      next={sample.spare({
        health: sample.health(22.8, "2026-12-07", 0.3),
        type: { ...part.type, id: sample.id(43), name: "Halden HX-22" },
        where: {
          state: "INSTALLED",
          drone: { id: sample.id(38), code: "AX-08", slot: "BATTERY_PRIMARY" },
          since: now,
        },
      })}
    />
  ),
  "phone-swap-stopped": () => (
    <SwapScreen
      {...swapData}
      next={sample.spare({ latestDecision: { ...sample.decisions[0], route: "RECYCLE", outcomes: [] } })}
    />
  ),
  "phone-swap-out": () => <SwapScreen {...swapData} next={null} />,
  "phone-waiting": () => (
    <WaitingView looked mine={sample.waiting} others={[]} why="signal" going={false} now={now} />
  ),
  "phone-waiting-no": () => (
    <WaitingView looked mine={sample.refusedOnes} others={[]} why={null} going={false} now={now} />
  ),
  "phone-waiting-empty": () => (
    <WaitingView looked mine={[]} others={sample.waiting.slice(0, 1)} why={null} going={false} now={now} />
  ),
  passport: () => <PublicPassportScreen {...passportData} passport={sample.passport} />,
  "passport-signed-in": () => (
    <PublicPassportScreen
      {...passportData}
      passport={{ ...sample.passport, documents: [] }}
      you={{ organisation: "Al Wakra Drone Repair", partnerCode: sample.partners.yourCode }}
    />
  ),
  "passport-elsewhere": () => (
    <PublicPassportScreen
      {...passportData}
      passport={sample.passport}
      you={{
        organisation: "Al Wakra Drone Repair",
        elsewhere: { id: who.organisationId, name: who.organisation },
      }}
    />
  ),
  "passport-unknown": () => <PublicPassportScreen {...passportData} passport={null} />,
  label: () => <LabelScreen {...labelData} />,
  "label-replaced": () => (
    <LabelScreen {...labelData} onThisComputer part={{ ...part, labels: [sample.label, sample.lostLabel] }} />
  ),
  labels: () => (
    <LabelsScreen {...{ who, now }} labels={{ items: sample.partLabels, next: "x" }} onThisComputer={false} />
  ),
  "labels-none": () => (
    <LabelsScreen
      {...{ who, now }}
      labels={{ items: [], next: null }}
      search="HT-99"
      onThisComputer={false}
    />
  ),
};

export default async function Preview({ params }: { params: Promise<{ screen: string }> }) {
  onlyForBuilders();
  await tongue();
  who.role = text.roles.FLEET_MANAGER.name;
  const screen = screens[(await params).screen];
  return screen ? screen() : notFound();
}
