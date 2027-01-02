# Completion Status

The **Overview** tab of a threat model shows how complete it is. It is worked out each time and cannot be ticked by hand.

## System definition

| Item | Done when |
| --- | --- |
| Data assets defined | There is at least one data asset |
| Components identified | There is a process or data store |
| Zones and boundaries identified | There is at least one zone |
| Flows defined | There is at least one flow |

## Coverage

| Item | Share of |
| --- | --- |
| Threats linked to components and flows | Components and flows that have a threat |
| Controls assigned | Threats that have a control |
| Owners assigned | Controls that have an owner |
| Controls verified | Controls that are verified |

Set-aside threats, and Rejected or Decommissioned controls, are left out.

**Pack Cross-Check** compares the model with the library packs set on its item. It is empty without packs.

These figures say what has been filled in. They do not say the system is safe. A model can be complete and still have exposed threats.
