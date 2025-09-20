# Custom Purchase Questions System

## Overview

The purchase questions system allows event organizers to collect custom information from ticket buyers during checkout. This goes beyond basic attendee details to gather specific data needed for event planning, compliance, preferences, and enhanced experiences.

---

## Question Types & Use Cases

### 1. **Text Input Questions**
```typescript
interface TextQuestion {
  type: 'text';
  sub_type: 'short' | 'long' | 'email' | 'phone' | 'url';
  validation?: {
    min_length?: number;
    max_length?: number;
    pattern?: string; // Regex pattern
    format?: 'email' | 'phone' | 'url' | 'postal_code';
  };
}
```

**Caribbean Use Cases:**
- "What island are you traveling from?"
- "Dietary restrictions or allergies?"
- "Emergency contact name and phone"
- "Hotel/accommodation details"
- "Special requests or accessibility needs"

### 2. **Multiple Choice Questions**
```typescript
interface MultipleChoiceQuestion {
  type: 'multiple_choice';
  sub_type: 'single' | 'multiple';
  options: Array<{
    id: string;
    label: string;
    value: string;
    additional_cost?: number; // Extra fee for this option
  }>;
  max_selections?: number; // For multiple choice
}
```

**Caribbean Use Cases:**
- **Transportation**: "How will you get to the venue?" (Car, Taxi, Bus, Boat)
- **Meal Preferences**: "Select your meal preferences" (Vegetarian, Vegan, Halal, Kosher, No restrictions)
- **T-shirt Size**: For events with merchandise
- **Accommodation**: "Where are you staying?" (Local, Hotel, Airbnb, Friends/Family)

### 3. **Dropdown/Select Questions**
```typescript
interface SelectQuestion {
  type: 'select';
  options: Array<{
    id: string;
    label: string;
    value: string;
    group?: string; // For grouped options
  }>;
  searchable?: boolean;
}
```

**Caribbean Use Cases:**
- **Country/Island Selection**: Pre-populated with Caribbean islands
- **Age Group**: Child (0-12), Teen (13-17), Adult (18-64), Senior (65+)
- **Language Preference**: English, Spanish, French, Dutch, Creole

### 4. **Date/Time Questions**
```typescript
interface DateTimeQuestion {
  type: 'date' | 'time' | 'datetime';
  validation?: {
    min_date?: string;
    max_date?: string;
    format?: string;
  };
}
```

**Caribbean Use Cases:**
- "When do you arrive on the island?"
- "What time do you plan to leave the event?"
- "Date of birth" (for age verification)

### 5. **Number Questions**
```typescript
interface NumberQuestion {
  type: 'number';
  validation?: {
    min?: number;
    max?: number;
    step?: number;
  };
  unit?: string; // e.g., "years", "USD", "people"
}
```

**Caribbean Use Cases:**
- "How many people in your group?"
- "Years of carnival experience?"
- "Budget for drinks (USD)?"

### 6. **File Upload Questions**
```typescript
interface FileQuestion {
  type: 'file';
  validation?: {
    accepted_types?: string[]; // ['image/*', '.pdf']
    max_size?: number; // In bytes
    max_files?: number;
  };
}
```

**Caribbean Use Cases:**
- "Upload photo ID" (for age-restricted events)
- "Upload medical certificate" (for physical activities)
- "Upload arrival flight details"

### 7. **Agreement/Checkbox Questions**
```typescript
interface AgreementQuestion {
  type: 'agreement';
  required: boolean;
  text: string; // Agreement text or terms
  link_url?: string; // Link to full terms
}
```

**Caribbean Use Cases:**
- Weather policy acknowledgment
- Photography consent
- Health and safety waivers
- Cultural sensitivity agreements

---

## Data Models

### Question Configuration Model

```typescript
// src/modules/events/models/purchase-question.ts
export const PurchaseQuestion = model.define("purchase_question", {
  id: model.id().primaryKey(),
  event_id: model.text().notNull(),

  // Question Details
  title: model.text().notNull(),
  description: model.text(),
  placeholder: model.text(),

  // Question Type & Configuration
  type: model.enum([
    'text', 'multiple_choice', 'select', 'date', 'time', 'datetime',
    'number', 'file', 'agreement', 'boolean'
  ]),

  config: model.json(), // Type-specific configuration
  /*
    For text: { sub_type, validation: { min_length, max_length, pattern } }
    For multiple_choice: { sub_type, options: [{ id, label, value, cost }], max_selections }
    For select: { options: [{ id, label, value, group }], searchable }
    For number: { validation: { min, max, step }, unit }
    For file: { validation: { accepted_types, max_size, max_files } }
  */

  // Behavior
  required: model.boolean().default(false),
  applies_to: model.enum(['order', 'ticket']), // Asked once per order or per ticket
  display_order: model.number().default(0),

  // Conditional Logic
  conditional_logic: model.json(), // Show/hide based on other answers
  /*
    {
      condition: 'show_if' | 'hide_if',
      rules: [
        {
          question_id: 'string',
          operator: 'equals' | 'not_equals' | 'contains' | 'greater_than' | 'less_than',
          value: any
        }
      ],
      logic: 'and' | 'or' // How to combine multiple rules
    }
  */

  // Ticket Tier Restrictions
  applicable_tiers: model.json(), // Array of tier IDs, empty = all tiers

  // Status
  is_active: model.boolean().default(true),

  // Relationships
  event: model.belongsTo(() => Event),

  // Metadata
  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
})
```

### Answer Storage Model

```typescript
// src/modules/events/models/purchase-answer.ts
export const PurchaseAnswer = model.define("purchase_answer", {
  id: model.id().primaryKey(),

  // References
  order_id: model.text().notNull(),
  ticket_id: model.text(), // Null for order-level questions
  question_id: model.text().notNull(),

  // Answer Data
  answer_value: model.json(), // Flexible storage for any answer type
  /*
    text: "string value"
    multiple_choice: ["option1", "option2"]
    select: "selected_option"
    date: "2024-07-15"
    number: 25
    file: [{ filename, url, size, type }]
    agreement: true
  */

  // Additional Costs (for paid options)
  additional_cost: model.bigNumber().default(0),

  // Relationships
  order: model.belongsTo(() => Order),
  ticket: model.belongsTo(() => Ticket).optional(),
  question: model.belongsTo(() => PurchaseQuestion),

  // Metadata
  created_at: model.dateTime().default(() => new Date()),
})
```

---

## Implementation

### Question Management Service

```typescript
// src/modules/events/services/purchase-question-service.ts
export class PurchaseQuestionService extends MedusaService({
  PurchaseQuestion,
  PurchaseAnswer,
}) {

  async createQuestion(
    eventId: string,
    questionData: CreateQuestionInput
  ): Promise<PurchaseQuestion> {
    // Validate question configuration
    this.validateQuestionConfig(questionData.type, questionData.config)

    return await this.createPurchaseQuestion({
      event_id: eventId,
      ...questionData,
      display_order: questionData.display_order || await this.getNextDisplayOrder(eventId),
    })
  }

  async getEventQuestions(
    eventId: string,
    tierIds?: string[]
  ): Promise<PurchaseQuestion[]> {
    const questions = await this.listPurchaseQuestions({
      event_id: eventId,
      is_active: true,
    }, {
      order: { display_order: 'ASC' }
    })

    // Filter by applicable tiers if specified
    if (tierIds?.length > 0) {
      return questions.filter(q =>
        !q.applicable_tiers?.length ||
        q.applicable_tiers.some(tierId => tierIds.includes(tierId))
      )
    }

    return questions
  }

  async validateAnswers(
    questions: PurchaseQuestion[],
    answers: Record<string, any>,
    context: { order_id: string, ticket_id?: string }
  ): Promise<ValidationResult> {
    const errors: ValidationError[] = []

    for (const question of questions) {
      const answer = answers[question.id]

      // Check if question should be shown (conditional logic)
      if (!this.shouldShowQuestion(question, answers)) {
        continue
      }

      // Check required
      if (question.required && (answer === undefined || answer === null || answer === '')) {
        errors.push({
          question_id: question.id,
          error: `${question.title} is required`,
        })
        continue
      }

      // Type-specific validation
      const typeValidation = this.validateByType(question, answer)
      if (!typeValidation.valid) {
        errors.push({
          question_id: question.id,
          error: typeValidation.error,
        })
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    }
  }

  private shouldShowQuestion(
    question: PurchaseQuestion,
    answers: Record<string, any>
  ): boolean {
    if (!question.conditional_logic) {
      return true
    }

    const { condition, rules, logic } = question.conditional_logic

    const ruleResults = rules.map(rule => {
      const answerValue = answers[rule.question_id]
      return this.evaluateRule(rule, answerValue)
    })

    const conditionMet = logic === 'and'
      ? ruleResults.every(r => r)
      : ruleResults.some(r => r)

    return condition === 'show_if' ? conditionMet : !conditionMet
  }

  private evaluateRule(rule: ConditionalRule, answerValue: any): boolean {
    switch (rule.operator) {
      case 'equals':
        return answerValue === rule.value
      case 'not_equals':
        return answerValue !== rule.value
      case 'contains':
        return Array.isArray(answerValue)
          ? answerValue.includes(rule.value)
          : String(answerValue).includes(String(rule.value))
      case 'greater_than':
        return Number(answerValue) > Number(rule.value)
      case 'less_than':
        return Number(answerValue) < Number(rule.value)
      default:
        return false
    }
  }

  async saveAnswers(
    orderId: string,
    answers: AnswerSubmission[],
    ticketId?: string
  ): Promise<PurchaseAnswer[]> {
    const savedAnswers: PurchaseAnswer[] = []

    for (const answer of answers) {
      // Calculate additional cost for paid options
      const additionalCost = await this.calculateAdditionalCost(
        answer.question_id,
        answer.value
      )

      const savedAnswer = await this.createPurchaseAnswer({
        order_id: orderId,
        ticket_id: ticketId,
        question_id: answer.question_id,
        answer_value: answer.value,
        additional_cost: additionalCost,
      })

      savedAnswers.push(savedAnswer)
    }

    // Update order total if there are additional costs
    const totalAdditionalCost = savedAnswers.reduce(
      (sum, answer) => sum + answer.additional_cost, 0
    )

    if (totalAdditionalCost > 0) {
      await this.orderService.addAdditionalCharges(orderId, totalAdditionalCost)
    }

    return savedAnswers
  }

  private async calculateAdditionalCost(
    questionId: string,
    answerValue: any
  ): Promise<number> {
    const question = await this.retrievePurchaseQuestion(questionId)

    if (question.type !== 'multiple_choice') {
      return 0
    }

    const selectedOptions = Array.isArray(answerValue) ? answerValue : [answerValue]
    const options = question.config.options || []

    return selectedOptions.reduce((total, selectedValue) => {
      const option = options.find(opt => opt.value === selectedValue)
      return total + (option?.additional_cost || 0)
    }, 0)
  }
}
```

---

## Frontend Components

### Question Builder (Admin)

```typescript
// components/admin/QuestionBuilder.tsx
export function QuestionBuilder({ eventId, onSave }: QuestionBuilderProps) {
  const [questions, setQuestions] = useState<PurchaseQuestion[]>([])
  const [editingQuestion, setEditingQuestion] = useState<PurchaseQuestion | null>(null)

  const questionTypes = [
    {
      type: 'text',
      label: 'Text Input',
      icon: '📝',
      description: 'Short or long text responses',
      subtypes: [
        { key: 'short', label: 'Short Text' },
        { key: 'long', label: 'Long Text' },
        { key: 'email', label: 'Email Address' },
        { key: 'phone', label: 'Phone Number' },
      ]
    },
    {
      type: 'multiple_choice',
      label: 'Multiple Choice',
      icon: '☑️',
      description: 'Single or multiple selections',
      caribbean_examples: [
        'Transportation method',
        'Meal preferences',
        'Island of origin',
        'Accommodation type'
      ]
    },
    {
      type: 'select',
      label: 'Dropdown',
      icon: '📋',
      description: 'Select from predefined options',
      caribbean_examples: [
        'Country/Island selector',
        'Age group',
        'Language preference'
      ]
    },
    {
      type: 'date',
      label: 'Date',
      icon: '📅',
      description: 'Date selection',
      caribbean_examples: [
        'Arrival date',
        'Date of birth',
        'Departure date'
      ]
    },
    {
      type: 'file',
      label: 'File Upload',
      icon: '📎',
      description: 'Document or image upload',
      caribbean_examples: [
        'Photo ID upload',
        'Medical certificate',
        'Flight details'
      ]
    },
    {
      type: 'agreement',
      label: 'Agreement',
      icon: '✅',
      description: 'Terms and conditions',
      caribbean_examples: [
        'Weather policy acknowledgment',
        'Photography consent',
        'Health waiver'
      ]
    }
  ]

  return (
    <div className="question-builder">
      <div className="builder-header">
        <h2>Purchase Questions</h2>
        <p>Collect custom information from ticket buyers during checkout</p>
      </div>

      <div className="question-types">
        <h3>Add Question Type</h3>
        <div className="type-grid">
          {questionTypes.map(type => (
            <QuestionTypeCard
              key={type.type}
              type={type}
              onClick={() => setEditingQuestion({ type: type.type, ...defaultConfig })}
            />
          ))}
        </div>
      </div>

      <div className="existing-questions">
        <h3>Current Questions</h3>
        <DragDropContext onDragEnd={handleReorder}>
          <Droppable droppableId="questions">
            {(provided) => (
              <div {...provided.droppableProps} ref={provided.innerRef}>
                {questions.map((question, index) => (
                  <Draggable key={question.id} draggableId={question.id} index={index}>
                    {(provided) => (
                      <QuestionCard
                        ref={provided.innerRef}
                        {...provided.draggableProps}
                        {...provided.dragHandleProps}
                        question={question}
                        onEdit={() => setEditingQuestion(question)}
                        onDelete={() => handleDelete(question.id)}
                      />
                    )}
                  </Draggable>
                ))}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      </div>

      {editingQuestion && (
        <QuestionEditor
          question={editingQuestion}
          eventId={eventId}
          onSave={(question) => {
            handleSaveQuestion(question)
            setEditingQuestion(null)
          }}
          onCancel={() => setEditingQuestion(null)}
        />
      )}
    </div>
  )
}
```

### Checkout Questions Component

```typescript
// components/checkout/PurchaseQuestions.tsx
export function PurchaseQuestions({
  questions,
  ticketTiers,
  onAnswersChange,
  initialAnswers = {}
}: PurchaseQuestionsProps) {
  const [answers, setAnswers] = useState<Record<string, any>>(initialAnswers)
  const [visibleQuestions, setVisibleQuestions] = useState<PurchaseQuestion[]>([])

  // Update visible questions based on conditional logic
  useEffect(() => {
    const visible = questions.filter(question =>
      shouldShowQuestion(question, answers)
    )
    setVisibleQuestions(visible)
  }, [questions, answers])

  const handleAnswerChange = (questionId: string, value: any) => {
    const newAnswers = { ...answers, [questionId]: value }
    setAnswers(newAnswers)
    onAnswersChange(newAnswers)
  }

  const groupedQuestions = {
    order: visibleQuestions.filter(q => q.applies_to === 'order'),
    ticket: visibleQuestions.filter(q => q.applies_to === 'ticket'),
  }

  return (
    <div className="purchase-questions">
      {groupedQuestions.order.length > 0 && (
        <div className="order-questions">
          <h3>Order Information</h3>
          <p>These questions apply to your entire order</p>

          {groupedQuestions.order.map(question => (
            <QuestionRenderer
              key={question.id}
              question={question}
              value={answers[question.id]}
              onChange={(value) => handleAnswerChange(question.id, value)}
            />
          ))}
        </div>
      )}

      {groupedQuestions.ticket.length > 0 && (
        <div className="ticket-questions">
          <h3>Attendee Information</h3>
          <p>These questions will be asked for each ticket holder</p>

          {ticketTiers.map(tier => (
            <div key={tier.id} className="tier-questions">
              <h4>{tier.name} Tickets</h4>

              {Array.from({ length: tier.quantity }).map((_, index) => (
                <div key={index} className="ticket-question-set">
                  <h5>Ticket {index + 1}</h5>

                  {groupedQuestions.ticket.map(question => (
                    <QuestionRenderer
                      key={`${question.id}_${tier.id}_${index}`}
                      question={question}
                      value={answers[`${question.id}_${tier.id}_${index}`]}
                      onChange={(value) =>
                        handleAnswerChange(`${question.id}_${tier.id}_${index}`, value)
                      }
                    />
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// Individual question renderer
function QuestionRenderer({ question, value, onChange }: QuestionRendererProps) {
  switch (question.type) {
    case 'text':
      return (
        <TextQuestion
          question={question}
          value={value}
          onChange={onChange}
        />
      )

    case 'multiple_choice':
      return (
        <MultipleChoiceQuestion
          question={question}
          value={value}
          onChange={onChange}
        />
      )

    case 'select':
      return (
        <SelectQuestion
          question={question}
          value={value}
          onChange={onChange}
        />
      )

    case 'date':
      return (
        <DateQuestion
          question={question}
          value={value}
          onChange={onChange}
        />
      )

    case 'file':
      return (
        <FileUploadQuestion
          question={question}
          value={value}
          onChange={onChange}
        />
      )

    case 'agreement':
      return (
        <AgreementQuestion
          question={question}
          value={value}
          onChange={onChange}
        />
      )

    default:
      return null
  }
}
```

---

## Caribbean-Specific Question Templates

### Event Type Templates

```typescript
const caribbeanQuestionTemplates = {
  carnival: [
    {
      title: "What island are you traveling from?",
      type: "select",
      config: {
        options: [
          { id: "local", label: "I'm local", value: "local" },
          { id: "trinidad", label: "Trinidad & Tobago", value: "trinidad" },
          { id: "barbados", label: "Barbados", value: "barbados" },
          { id: "jamaica", label: "Jamaica", value: "jamaica" },
          { id: "other_caribbean", label: "Other Caribbean Island", value: "other_caribbean" },
          { id: "international", label: "Outside Caribbean", value: "international" },
        ]
      },
      applies_to: "order",
      required: true,
    },
    {
      title: "Transportation to venue",
      type: "multiple_choice",
      config: {
        sub_type: "single",
        options: [
          { id: "car", label: "Personal Vehicle", value: "car" },
          { id: "taxi", label: "Taxi/Ride Share", value: "taxi" },
          { id: "bus", label: "Public Transport", value: "bus" },
          { id: "walking", label: "Walking", value: "walking" },
        ]
      },
      applies_to: "order",
    },
    {
      title: "Do you have any dietary restrictions?",
      type: "multiple_choice",
      config: {
        sub_type: "multiple",
        options: [
          { id: "none", label: "No restrictions", value: "none" },
          { id: "vegetarian", label: "Vegetarian", value: "vegetarian" },
          { id: "vegan", label: "Vegan", value: "vegan" },
          { id: "halal", label: "Halal", value: "halal" },
          { id: "kosher", label: "Kosher", value: "kosher" },
          { id: "allergies", label: "Food allergies (specify below)", value: "allergies" },
        ]
      },
      applies_to: "ticket",
    }
  ],

  beach_party: [
    {
      title: "Swimming ability",
      type: "select",
      config: {
        options: [
          { id: "excellent", label: "Excellent swimmer", value: "excellent" },
          { id: "good", label: "Good swimmer", value: "good" },
          { id: "basic", label: "Basic swimming", value: "basic" },
          { id: "non_swimmer", label: "Non-swimmer", value: "non_swimmer" },
        ]
      },
      applies_to: "ticket",
      required: true,
    },
    {
      title: "Emergency contact information",
      type: "text",
      config: {
        sub_type: "short",
        validation: { min_length: 5, max_length: 100 }
      },
      applies_to: "ticket",
      required: true,
    }
  ],

  boat_party: [
    {
      title: "Experience with boat travel",
      type: "select",
      config: {
        options: [
          { id: "experienced", label: "Very experienced", value: "experienced" },
          { id: "some", label: "Some experience", value: "some" },
          { id: "first_time", label: "First time", value: "first_time" },
        ]
      },
      applies_to: "ticket",
    },
    {
      title: "Motion sickness susceptibility",
      type: "select",
      config: {
        options: [
          { id: "none", label: "No issues", value: "none" },
          { id: "mild", label: "Mild sensitivity", value: "mild" },
          { id: "severe", label: "Severe motion sickness", value: "severe" },
        ]
      },
      applies_to: "ticket",
      required: true,
    }
  ]
}
```

---

## Analytics & Reporting

### Question Analytics Dashboard

```typescript
// src/modules/analytics/services/question-analytics-service.ts
export class QuestionAnalyticsService extends MedusaService({
  PurchaseAnswer,
  PurchaseQuestion,
}) {

  async getQuestionResponseSummary(
    eventId: string,
    questionId: string
  ): Promise<QuestionSummary> {
    const question = await this.retrievePurchaseQuestion(questionId)
    const answers = await this.listPurchaseAnswers({
      question_id: questionId,
    })

    const summary: QuestionSummary = {
      question_id: questionId,
      question_title: question.title,
      question_type: question.type,
      total_responses: answers.length,
      response_rate: 0, // Calculate based on total orders/tickets
    }

    switch (question.type) {
      case 'multiple_choice':
      case 'select':
        summary.value_distribution = this.calculateChoiceDistribution(answers)
        break

      case 'text':
        summary.text_responses = answers.map(a => a.answer_value)
        break

      case 'number':
        summary.numeric_stats = this.calculateNumericStats(answers)
        break

      case 'date':
        summary.date_distribution = this.calculateDateDistribution(answers)
        break
    }

    return summary
  }

  async generateEventInsights(eventId: string): Promise<EventInsights> {
    const questions = await this.getEventQuestions(eventId)
    const insights: EventInsights = {
      event_id: eventId,
      demographic_insights: {},
      logistics_planning: {},
      accessibility_needs: {},
      marketing_insights: {},
    }

    for (const question of questions) {
      const summary = await this.getQuestionResponseSummary(eventId, question.id)

      // Categorize insights based on question content
      if (this.isDemographicQuestion(question)) {
        insights.demographic_insights[question.id] = summary
      } else if (this.isLogisticsQuestion(question)) {
        insights.logistics_planning[question.id] = summary
      } else if (this.isAccessibilityQuestion(question)) {
        insights.accessibility_needs[question.id] = summary
      }
    }

    return insights
  }

  private calculateChoiceDistribution(answers: PurchaseAnswer[]): ChoiceDistribution {
    const distribution: Record<string, number> = {}

    answers.forEach(answer => {
      const values = Array.isArray(answer.answer_value)
        ? answer.answer_value
        : [answer.answer_value]

      values.forEach(value => {
        distribution[value] = (distribution[value] || 0) + 1
      })
    })

    return Object.entries(distribution).map(([value, count]) => ({
      value,
      count,
      percentage: (count / answers.length) * 100,
    }))
  }
}
```

This system provides comprehensive custom question functionality that goes beyond Hi.Events by adding Caribbean-specific templates, conditional logic, file uploads, and detailed analytics for event organizers.

<function_calls>
<invoke name="TodoWrite">
<parameter name="todos">[{"content": "Research Hi.Events purchase questions functionality", "status": "completed", "activeForm": "Researching Hi.Events purchase questions functionality"}, {"content": "Design custom questions system for events", "status": "completed", "activeForm": "Designing custom questions system for events"}, {"content": "Create question types and validation system", "status": "completed", "activeForm": "Creating question types and validation system"}, {"content": "Implement conditional question logic", "status": "completed", "activeForm": "Implementing conditional question logic"}, {"content": "Design data collection and reporting for organizers", "status": "completed", "activeForm": "Designing data collection and reporting for organizers"}, {"content": "Update checkout flow with custom questions", "status": "completed", "activeForm": "Updating checkout flow with custom questions"}]