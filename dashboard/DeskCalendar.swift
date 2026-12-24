import Foundation
import EventKit
struct Failure: Error {}
func require(_ ok: Bool) throws { if !ok {throw Failure()} }
func ms(_ date: Date)->Int64 {Int64((date.timeIntervalSince1970*1000).rounded())}
@main struct DeskCalendar {
 static func main() async {
  do {
   let input=FileHandle.standardInput.readDataToEndOfFile()
   guard let req=try JSONSerialization.jsonObject(with:input) as? [String:Any], let op=req["op"] as? String else {throw Failure()}
   if op=="selftest" {print("{\"ok\":true}");return}
   let store=EKEventStore()
   if op=="connect" {let granted=try await store.requestFullAccessToEvents();try require(granted)}
   try require(EKEventStore.authorizationStatus(for:.event) == .fullAccess)
   let calendars=store.calendars(for:.event)
   func selected(_ id:String)throws->EKCalendar {guard let c=calendars.first(where:{$0.calendarIdentifier==id}) else {throw Failure()};return c}
   func date(_ key:String)throws->Date {guard let n=req[key] as? NSNumber else {throw Failure()};return Date(timeIntervalSince1970:n.doubleValue/1000)}
   var result:[String:Any]=[:]
   switch op {
   case "list","connect":result["rows"]=calendars.map{["id":$0.calendarIdentifier,"title":$0.title,"write":$0.allowsContentModifications] as [String:Any]}
   case "busy":
    guard let ids=req["ids"] as? [String], !ids.isEmpty else {throw Failure()}
    let query=store.predicateForEvents(withStart:try date("start"),end:try date("end"),calendars:try ids.map(selected))
    result["busy"]=store.events(matching:query).filter{$0.status != .canceled && $0.availability != .free}.map{["start":ms($0.startDate),"end":ms($0.endDate)]}
   case "insert","move","cancel":
    guard let target=req["target"] as? String,let key=req["key"] as? String else {throw Failure()}
    let cal=try selected(target);try require(cal.allowsContentModifications)
    let tag="Desk reference: "+key
    let event:EKEvent
    if op=="insert" {event=EKEvent(eventStore:store);event.calendar=cal;event.title="Desk appointment";event.notes=tag}
    else {
     guard let eid=req["event"] as? String,let old=store.event(withIdentifier:eid),old.calendar.calendarIdentifier==target,old.notes==tag,!old.hasRecurrenceRules,!old.hasAttendees else {throw Failure()}
     let a=try date("oldStart"),b=try date("oldEnd");try require(ms(old.startDate)==ms(a) && ms(old.endDate)==ms(b));event=old
    }
    if op=="cancel" {let eid=event.eventIdentifier!;try store.remove(event,span:.thisEvent,commit:true);store.reset();try require(store.event(withIdentifier:eid)==nil);result["deleted"]=true}
    else {let start=try date("start"),end=try date("end");event.startDate=start;event.endDate=end;try store.save(event,span:.thisEvent,commit:true);let eid=event.eventIdentifier!;store.reset();guard let read=store.event(withIdentifier:eid),read.calendar.calendarIdentifier==target,read.notes==tag,ms(read.startDate)==ms(start),ms(read.endDate)==ms(end) else {throw Failure()};result["event"]=eid}
   default:throw Failure()
   }
   FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:result))
  } catch {exit(2)}
 }
}
