```mermaid
erDiagram

        check_in_result {
            VALID VALID
USED USED
WRONG_SHOWTIME WRONG_SHOWTIME
UNPAID UNPAID
NOT_FOUND NOT_FOUND
CHECKED_IN CHECKED_IN
        }
    


        seat_type {
            STANDARD STANDARD
PREMIUM PREMIUM
SOFA SOFA
BLOCKED BLOCKED
        }
    


        movie_status {
            NOW NOW
SOON SOON
ARCHIVED ARCHIVED
        }
    


        order_event_type {
            CREATED CREATED
PAYMENT_FAILED PAYMENT_FAILED
PAID PAID
TICKETS_SENT TICKETS_SENT
EXPIRED EXPIRED
CANCELLED CANCELLED
REFUNDED REFUNDED
        }
    


        order_status {
            PENDING PENDING
PAID PAID
EXPIRED EXPIRED
FAILED FAILED
CANCELLED CANCELLED
        }
    


        payment_status {
            PENDING PENDING
SUCCEEDED SUCCEEDED
FAILED FAILED
REFUNDED REFUNDED
        }
    


        payment_provider {
            FAKE FAKE
WAYFORPAY WAYFORPAY
        }
    


        screening_seat_status {
            FREE FREE
HELD HELD
SOLD SOLD
        }
    


        screening_format {
            TWO_D TWO_D
THREE_D THREE_D
IMAX IMAX
        }
    


        screening_status {
            ACTIVE ACTIVE
CANCELLED CANCELLED
        }
    


        role {
            USER USER
ADMIN ADMIN
        }
    
  "check_in_scans" {
    Int id "🗝️"
    String ticket_code 
    Int screening_id "❓"
    CheckInResult result 
    String actor_id "❓"
    DateTime created_at 
    }
  

  "halls" {
    Int id "🗝️"
    String name 
    Int rows 
    Int cols 
    Int aisles 
    Int premium_rows 
    Int sofa_count "❓"
    Int sofa_aisles 
    ScreeningFormat formats 
    }
  

  "seats" {
    Int id "🗝️"
    Int hall_id 
    Int row 
    Int number 
    SeatType type 
    }
  

  "movies" {
    Int id "🗝️"
    Int tmdb_id "❓"
    String title 
    String overview "❓"
    Int runtime_minutes 
    String poster_path "❓"
    DateTime release_date "❓"
    String genres 
    Float rating "❓"
    MovieStatus status 
    DateTime opens_at "❓"
    String age_rating "❓"
    String trailer_key "❓"
    String original_language 
    String tint 
    DateTime last_synced_at "❓"
    DateTime created_at 
    DateTime updated_at 
    }
  

  "order_events" {
    Int id "🗝️"
    String order_id 
    OrderEventType type 
    String actor_id "❓"
    DateTime created_at 
    }
  

  "order_items" {
    Int id "🗝️"
    String order_id 
    Int screening_seat_id 
    Int price 
    }
  

  "orders" {
    String id "🗝️"
    String code 
    String user_id 
    Int screening_id 
    OrderStatus status 
    Int total_amount 
    DateTime expires_at 
    DateTime created_at 
    DateTime updated_at 
    }
  

  "payments" {
    String id "🗝️"
    String order_id 
    PaymentProvider provider 
    String provider_payment_id 
    PaymentStatus status 
    Int amount 
    DateTime created_at 
    DateTime updated_at 
    }
  

  "screening_seats" {
    Int id "🗝️"
    Int screening_id 
    Int seat_id 
    ScreeningSeatStatus status 
    Int price 
    DateTime held_until "❓"
    }
  

  "screenings" {
    Int id "🗝️"
    Int movie_id 
    Int hall_id 
    DateTime starts_at 
    DateTime ends_at 
    ScreeningFormat format 
    String language 
    ScreeningStatus status 
    Int standard_price 
    Int premium_price 
    }
  

  "tickets" {
    String id "🗝️"
    String order_id 
    Int screening_seat_id 
    String code 
    DateTime issued_at 
    DateTime used_at "❓"
    }
  

  "users" {
    String id "🗝️"
    String name "❓"
    String email 
    String password_hash 
    Role role 
    DateTime created_at 
    DateTime updated_at 
    }
  
    "check_in_scans" }o--|o "screenings" : "screening"
    "check_in_scans" |o--|| "check_in_result" : "enum:result"
    "check_in_scans" }o--|o "users" : "actor"
    "halls" |o--}o "screening_format" : "enum:formats"
    "seats" }o--|| "halls" : "hall"
    "seats" |o--|| "seat_type" : "enum:type"
    "movies" |o--|| "movie_status" : "enum:status"
    "order_events" }o--|| "orders" : "order"
    "order_events" |o--|| "order_event_type" : "enum:type"
    "order_events" }o--|o "users" : "actor"
    "order_items" }o--|| "orders" : "order"
    "order_items" }o--|| "screening_seats" : "screeningSeat"
    "orders" }o--|| "users" : "user"
    "orders" }o--|| "screenings" : "screening"
    "orders" |o--|| "order_status" : "enum:status"
    "payments" }o--|| "orders" : "order"
    "payments" |o--|| "payment_provider" : "enum:provider"
    "payments" |o--|| "payment_status" : "enum:status"
    "screening_seats" }o--|| "screenings" : "screening"
    "screening_seats" }o--|| "seats" : "seat"
    "screening_seats" |o--|| "screening_seat_status" : "enum:status"
    "screenings" }o--|| "movies" : "movie"
    "screenings" }o--|| "halls" : "hall"
    "screenings" |o--|| "screening_format" : "enum:format"
    "screenings" |o--|| "screening_status" : "enum:status"
    "tickets" }o--|| "orders" : "order"
    "tickets" |o--|| "screening_seats" : "screeningSeat"
    "users" |o--|| "role" : "enum:role"
```
